import {expect, test} from './support/fixtures';
import {
    ensureGameSocket,
    primeCharInfo,
    pushText,
    submitCommand,
    waitForCommandInput,
    waitForOutputContaining,
} from './support/mocks';
import {openSettings, saveSettings} from './support/settings';
import type {Page} from '@playwright/test';

const OUTPUT = '#main_text_output_msg_wrapper';
const COMBAT = '.combat-popup__messages';

const scrollTop = (page: Page, sel: string) => page.locator(sel).evaluate(el => el.scrollTop);
const setScrollTop = (page: Page, sel: string, top: number) =>
    page.locator(sel).evaluate((el, to) => { el.scrollTop = to; }, top);
const fromBottom = (page: Page, sel: string) =>
    page.locator(sel).evaluate(el => el.scrollHeight - el.scrollTop - el.clientHeight);

async function start(page: Page, splitViewEnabled: boolean) {
    await page.addInitScript((enabled) => {
        if (!localStorage.getItem('uiSettings')) {
            localStorage.setItem('uiSettings', JSON.stringify({splitViewEnabled: enabled}));
        }
    }, splitViewEnabled);
    await page.goto('/');
    await waitForCommandInput(page);
    await ensureGameSocket(page);
}

async function pushLines(page: Page, count: number) {
    await pushText(page, Array.from({length: count}, (_, i) => `Line ${i + 1}`).join('\n') + '\n');
    await waitForOutputContaining(page, `Line ${count}`);
    // Appending holds off scroll detection for a moment.
    await page.waitForTimeout(600);
}

test.describe('Split view switched off', () => {
    test('main output: no pane, new lines do not move the view, following resumes at the bottom', async ({page}) => {
        await start(page, false);
        await pushLines(page, 120);

        // A real gesture: the wheel opens the scrolled-up state before the scroll.
        await page.locator(OUTPUT).hover();
        await page.mouse.wheel(0, -500);
        await expect.poll(() => fromBottom(page, OUTPUT)).toBeGreaterThan(300);
        await page.waitForTimeout(400);
        const top = await scrollTop(page, OUTPUT);

        for (let i = 1; i <= 5; i++) await pushText(page, `Nowa linia ${i}`);
        await waitForOutputContaining(page, 'Nowa linia 5');
        await page.waitForTimeout(400);
        expect(await scrollTop(page, OUTPUT)).toBe(top);
        await expect(page.locator('#split-bottom')).toBeHidden();
        await expect(page.locator('#split-close')).toBeHidden();
        await expect(page.locator('#sticky-area > *')).toHaveCount(0);

        await page.mouse.wheel(0, 5000);
        await expect.poll(() => fromBottom(page, OUTPUT)).toBeLessThan(2);
        await page.waitForTimeout(300);
        await pushText(page, 'Znowu na dole');
        await waitForOutputContaining(page, 'Znowu na dole');
        await expect.poll(() => fromBottom(page, OUTPUT)).toBeLessThan(2);
    });

    test('main output: a double click goes back to the bottom', async ({page}) => {
        await start(page, false);
        await pushLines(page, 120);
        await setScrollTop(page, OUTPUT, 0);
        await page.waitForTimeout(300);

        const box = (await page.locator(OUTPUT).boundingBox())!;
        await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
        await expect.poll(() => fromBottom(page, OUTPUT)).toBeLessThan(2);
    });

    test('Walka: no pane, new lines do not move the view, following resumes at the bottom', async ({page}) => {
        await start(page, false);
        await primeCharInfo(page, {name: 'WalkaTester'});
        await submitCommand(page, '/walkaw');
        const combat = page.locator('.combat-popup');
        await expect(combat).toBeVisible();
        const hit = (i: number) => pushText(page, `Lekko ranisz Orka mieczem po raz ${i}.`, {type: 'combat.avatar'});
        for (let i = 1; i <= 60; i++) await hit(i);
        await expect(combat.locator('.combat-popup__message')).toHaveCount(60);
        await page.waitForTimeout(400);

        await setScrollTop(page, COMBAT, 100);
        await page.waitForTimeout(300);
        await hit(61);
        await expect(combat.locator('.combat-popup__message')).toHaveCount(61);
        await page.waitForTimeout(300);
        expect(await scrollTop(page, COMBAT)).toBe(100);
        await expect(combat.locator('.popup-split-bottom')).toHaveCount(0);

        await setScrollTop(page, COMBAT, 1e6);
        await page.waitForTimeout(300);
        await hit(62);
        await expect(combat.locator('.combat-popup__message')).toHaveCount(62);
        await expect.poll(() => fromBottom(page, COMBAT)).toBeLessThan(2);
    });

    test('the checkbox hides the pane at once while scrolled up, moves nothing, and is kept', async ({page}) => {
        await start(page, true);
        await pushLines(page, 120);
        // Opening the dialog may hand focus around; scroll up once it is open.
        const modal = await openSettings(page, 'ui-windows');
        await setScrollTop(page, OUTPUT, 200);
        await expect(page.locator('#split-bottom')).not.toHaveClass(/split-hidden/);

        await modal.locator('#ui-split-view').uncheck();
        await expect(page.locator('#split-bottom')).toHaveClass(/split-hidden/);
        await page.waitForTimeout(300);
        expect(await scrollTop(page, OUTPUT)).toBe(200);

        await modal.locator('#ui-split-view').check();
        await expect(page.locator('#split-bottom')).not.toHaveClass(/split-hidden/);
        expect(await scrollTop(page, OUTPUT)).toBe(200);

        await modal.locator('#ui-split-view').uncheck();
        await saveSettings(page);
        await page.reload();
        await waitForCommandInput(page);
        await openSettings(page, 'ui-windows');
        await expect(page.locator('#ui-split-view')).not.toBeChecked();
    });
});
