import {expect, test} from './support/fixtures';
import type {Page} from '@playwright/test';
import {ensureGameSocket, pushGmcp, waitForCommandInput} from './support/mocks';
import {openSettings, saveSettings} from './support/settings';

/**
 * "zawsze" on a footer item (uiSettings.footerComponents[].alwaysVisible): the
 * chip keeps its place, dimmed, while it has nothing to show.
 */

async function start(page: Page) {
    await page.goto('/');
    await waitForCommandInput(page);
    await ensureGameSocket(page);
}

test.describe('Footer items always visible', () => {
    test('an idle combat timer marked "zawsze" stays in the footer, unless it is hidden', async ({page}) => {
        await start(page);
        const chip = page.locator('#combat-timer .chip');
        await expect(page.locator('#lamp-timer .chip')).toBeVisible();
        await expect(chip).toHaveCount(0);

        let modal = await openSettings(page, 'ui-footer');
        const always = modal.locator('#fc-always-combat-timer');
        await expect(always).not.toBeChecked();
        await expect(modal.locator('#fc-lamp-timer'), 'the lamp never leaves').toBeVisible();
        await expect(modal.locator('#fc-always-lamp-timer')).toHaveCount(0);
        await always.check();
        await saveSettings(page);

        await expect(chip).toBeVisible();
        await expect(chip).toHaveText('Walka-');
        await expect(chip).toHaveCSS('opacity', '0.5');

        await page.reload();
        await waitForCommandInput(page);
        await ensureGameSocket(page);
        await expect(chip, 'kept after a reload').toHaveText('Walka-');

        // Leaving a fight starts the countdown: the chip is its usual self.
        await pushGmcp(page, 'char.info', {object_num: 12345});
        await pushGmcp(page, 'objects.data', {12345: {attack_num: 67890}});
        await pushGmcp(page, 'objects.data', {12345: {attack_num: false}});
        await expect(chip).toHaveText(/^Walka\d+$/);
        await expect(chip).toHaveCSS('opacity', '1');

        modal = await openSettings(page, 'ui-footer');
        await modal.locator('#fc-combat-timer').uncheck();
        await expect(modal.locator('#fc-always-combat-timer')).toBeDisabled();
        await saveSettings(page);
        await expect(page.locator('#combat-timer')).toHaveCount(0);
    });

    test('every item marked "zawsze" fits the forged theme and the one-line phone footer', async ({page}, testInfo) => {
        await start(page);
        const modal = await openSettings(page, 'ui-appearance');
        await modal.locator('#ui-color-theme').selectOption('forged');
        await saveSettings(page);

        const height = async () => (await page.locator('#char-state').boundingBox())!.height;
        await page.setViewportSize({width: 390, height: 844});
        await expect(page.locator('#footer-chips')).toHaveCSS('overflow-x', 'auto');
        const before = await height();

        await page.setViewportSize({width: 1280, height: 800});
        const footer = await openSettings(page, 'ui-footer');
        const boxes = footer.locator('[id^="fc-always-"]:enabled');
        await expect(boxes).toHaveCount(13); // the connection readout is hidden by default
        for (const box of await boxes.all()) await box.check();
        await footer.locator('#fc-always-combat-timer').scrollIntoViewIfNeeded();
        await testInfo.attach('settings', {body: await page.screenshot(), contentType: 'image/png'});
        await saveSettings(page);

        await expect(page.locator('#combat-timer .chip')).toHaveCSS('opacity', '0.5');
        await testInfo.attach('forged', {body: await page.screenshot(), contentType: 'image/png'});

        await page.setViewportSize({width: 390, height: 844});
        await expect(page.locator('#footer-chips .chip--idle').first()).toBeVisible();
        expect(await height(), 'the folded footer keeps its height').toBe(before);
        await testInfo.attach('phone', {body: await page.screenshot(), contentType: 'image/png'});
    });
});
