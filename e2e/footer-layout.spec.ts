import {expect, test} from './support/fixtures';
import type {Page} from '@playwright/test';
import {ensureGameSocket, getCommandLog, GMCP_PATHS, pushGmcp, pushText, waitForCommandInput} from './support/mocks';
import {openSettings, saveSettings} from './support/settings';

/**
 * The footer layout (uiSettings.footerLayout): one pick, drawn by every UI.
 * The Arkadia layout puts the exits, the vitals and the chips side by side.
 */

async function pickLayout(page: Page, footerLayout: string): Promise<void> {
    await page.addInitScript((choice) => {
        const raw = localStorage.getItem('uiSettings');
        const settings = raw ? JSON.parse(raw) : {};
        localStorage.setItem('uiSettings', JSON.stringify({...settings, footerLayout: choice}));
    }, footerLayout);
}

async function enterRoom(page: Page): Promise<void> {
    await pushGmcp(page, GMCP_PATHS.ROOM_INFO, {id: 1, exits: ['polnoc', 'wschod', 'gora', 'wyjscie']});
}

test.describe('Footer layout', () => {
    test('the Arkadia layout, picked in the settings, lays the exits, vitals and chips out side by side', async ({page}) => {
        await page.setViewportSize({width: 1280, height: 800});
        await page.goto('/');
        await waitForCommandInput(page);
        await ensureGameSocket(page);
        await expect(page.locator('.footer-compass')).toHaveCount(0);

        const modal = await openSettings(page, 'ui-footer');
        await modal.locator('#ui-footer-layout').selectOption('arkadia');
        await saveSettings(page);

        await enterRoom(page);
        await pushGmcp(page, 'char.state', {hp: 6, fatigue: 2, stuffed: 3, soaked: 3, mana: 8});

        const status = page.locator('#char-state');
        const compass = status.locator('.footer-compass');
        await expect(compass.locator('[data-dir="n"]')).toBeEnabled();
        await expect(compass.locator('[data-dir="u"]')).toBeEnabled();
        await expect(compass.locator('[data-dir="s"]')).toBeDisabled();
        await expect(compass.locator('.footer-compass__exit')).toHaveText(['wyjscie']);
        await expect(status.locator('.status-vitals--grid .vital').first()).toBeVisible();
        await expect(status.locator('#footer-chips.footer-chip-grid.footer-chips--text')).toBeVisible();

        // The three columns sit side by side, the compass first.
        const left = async (selector: string) => status.locator(selector).evaluate((el) => el.getBoundingClientRect().left);
        expect(await left('.footer-compass')).toBeLessThan(await left('.status-vitals'));
        expect(await left('.status-vitals')).toBeLessThan(await left('#footer-chips'));

        await compass.locator('[data-dir="n"]').click();
        await compass.locator('.footer-compass__exit').click();
        await expect.poll(() => getCommandLog(page)).toEqual(expect.arrayContaining(['n', 'wyjscie']));
    });

    test('each layout offers its own adjustments, and they reshape the footer', async ({page}) => {
        await page.setViewportSize({width: 1280, height: 800});
        await page.goto('/');
        await waitForCommandInput(page);
        await ensureGameSocket(page);
        await enterRoom(page);

        const modal = await openSettings(page, 'ui-footer');
        await modal.locator('#ui-footer-layout').selectOption('stock');
        await expect(modal.locator('#ui-footer-chip-arrange')).toBeVisible();
        await expect(modal.locator('#ui-footer-chip-rows')).toHaveCount(0);

        await modal.locator('#ui-footer-layout').selectOption('arkadia');
        await expect(modal.locator('#ui-footer-chip-arrange')).toHaveCount(0);
        await modal.locator('#ui-footer-chip-rows').fill('2');
        await modal.locator('#ui-footer-chip-look').selectOption('icon');
        await modal.locator('#ui-footer-compass').uncheck();
        await expect(modal.locator('#ui-footer-compass-width')).toHaveCount(0);
        await saveSettings(page);

        const grid = page.locator('#char-state #footer-chips.footer-chip-grid');
        await expect(grid).toBeVisible();
        await expect(grid).not.toHaveClass(/footer-chips--text/);
        expect(await grid.evaluate((el) => (el as HTMLElement).style.getPropertyValue('--chip-rows'))).toBe('2');
        await expect(page.locator('.footer-compass')).toHaveCount(0);

        // Lampa and Fajka share the first column: one width, whatever their text.
        const width = (id: string) => grid.locator(`#${id} .chip`).evaluate((el) => el.getBoundingClientRect().width);
        const lamp = await width('lamp-timer');
        expect(lamp).toBeGreaterThan(0);
        expect(await width('pipe-status')).toBeCloseTo(lamp, 0);
    });

    test('the classic line in the text look keeps every chip on one line while they fit', async ({page}) => {
        await page.setViewportSize({width: 1280, height: 800});
        await page.goto('/');
        await waitForCommandInput(page);
        await ensureGameSocket(page);
        await pushText(page, 'Jest w przyblizeniu szosta rano, 1 dzien miesiaca Nachhexen wedlug Kalendarza Imperialnego.');

        const modal = await openSettings(page, 'ui-footer');
        await modal.locator('#ui-footer-layout').selectOption('stock');
        await modal.locator('#ui-footer-chip-look').selectOption('text');
        await saveSettings(page);

        const chips = page.locator('#footer-chips.footer-chips--text');
        await expect(chips.locator('#clock-display')).toContainText('06:00');
        await expect(chips.locator('#lamp-timer')).toBeVisible();
        // A new reading redraws the clock, which has the line measured again.
        await pushText(page, 'Jest w przyblizeniu siodma rano, 1 dzien miesiaca Nachhexen wedlug Kalendarza Imperialnego.');
        await expect(chips.locator('#clock-display')).toContainText('07:00');
        await expect(page.locator('#char-state .status-more')).toHaveCount(0);
        // The clock leads with its value, so its label takes no colon, and stays one line high.
        const clockLabel = chips.locator('#clock-display .chip__lab');
        expect(await clockLabel.evaluate((el) => getComputedStyle(el, '::after').content)).toBe('none');
        expect(await chips.locator('#clock-display .chip').evaluate((el) => el.getBoundingClientRect().height)).toBeLessThan(24);
    });

    test('the Piętrowy (forge) layout: binds row, spaced chips, vitals over a Postępy bar', async ({page}) => {
        await page.setViewportSize({width: 1280, height: 800});
        await pickLayout(page, 'forge');
        await page.goto('/');
        await waitForCommandInput(page);
        await ensureGameSocket(page);
        await pushGmcp(page, 'char.state', {hp: 6, fatigue: 2, improve: 5});

        // The binds band is the bind row itself, not part of the status line.
        await expect(page.locator('#multi-binds')).toContainText('Brak akcji');
        await expect(page.locator('#char-state #multi-binds')).toHaveCount(0);

        const chips = page.locator('#char-state #footer-chips.footer-strip');
        await expect(chips).toBeVisible();
        expect(await chips.evaluate((el) => getComputedStyle(el).columnGap)).toBe('6px');

        // Postępy leaves the vitals for a bar of its own under them.
        const vitals = page.locator('.footer-band .footer-vitals');
        await expect(vitals.locator('.improve-bar .improve-seg.on')).toHaveCount(5);
        await expect(vitals.locator('.vital[data-vital="improve"]')).toHaveCount(0);
        await expect(vitals.locator('.vital[data-vital="hp"]')).toBeVisible();
        expect(await vitals.locator('.status-vitals').evaluate((el) => getComputedStyle(el).borderRightWidth)).toBe('0px');
    });

    test('the Arkadia vitals share their cell evenly, labels and meters aligned in columns', async ({page}) => {
        await page.setViewportSize({width: 1280, height: 800});
        await pickLayout(page, 'arkadia');
        await page.goto('/');
        await waitForCommandInput(page);
        await ensureGameSocket(page);
        await pushGmcp(page, 'char.state', {hp: 6, fatigue: 2, stuffed: 1, soaked: 1, mana: 3, encumbrance: 2, intox: 3});

        const grid = page.locator('#char-state .status-vitals--grid');
        const vitals = grid.locator('.vital');
        await expect(vitals).toHaveCount(7);
        const box = async (locator: ReturnType<typeof page.locator>) => locator.evaluate((el) => {
            const rect = el.getBoundingClientRect();
            return {left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom};
        });
        // Four to a line: the first and fifth vital share a column.
        const [first, fifth, fourth] = [vitals.nth(0), vitals.nth(4), vitals.nth(3)];
        expect((await box(fifth.locator('.vital__label'))).left).toBeCloseTo((await box(first.locator('.vital__label'))).left, 0);
        const meter = '.vital__label + *';
        expect((await box(fifth.locator(meter))).left).toBeCloseTo((await box(first.locator(meter))).left, 0);
        // The lines spread over the cell's height, the columns over its width.
        const cell = await box(grid);
        expect((await box(fifth)).top).toBeGreaterThan((cell.top + cell.bottom) / 2);
        expect((await box(fourth)).right).toBeGreaterThan(cell.right - 6);
    });

    test('Postępy as a bar shows what the game reported before it was switched on, in every layout', async ({page}) => {
        await page.setViewportSize({width: 1280, height: 800});
        await page.goto('/');
        await waitForCommandInput(page);
        await ensureGameSocket(page);
        // Reported once, long before the setting changes; nothing comes after it.
        await pushGmcp(page, 'char.state', {hp: 6, fatigue: 2, improve: 7});
        await pushGmcp(page, 'char.state', {fatigue: 3});

        for (const layout of ['stock', 'arkadia']) {
            const modal = await openSettings(page, 'ui-footer');
            await modal.locator('#ui-footer-layout').selectOption(layout);
            await modal.locator('#ui-footer-improve-bar').check();
            await saveSettings(page);

            const bar = page.locator('#char-state .improve-bar');
            await expect(bar, layout).toBeVisible();
            await expect(bar.locator('.improve-seg.on'), layout).toHaveCount(7);
            await expect(page.locator('#char-state .vital[data-vital="hp"]'), layout).toBeVisible();
        }
    });

    test('on the classic line, Postępy as a bar runs exactly under the vitals, the divider beside both', async ({page}) => {
        await page.setViewportSize({width: 1280, height: 800});
        await pickLayout(page, 'stock');
        await page.addInitScript(() => {
            const settings = JSON.parse(localStorage.getItem('uiSettings') ?? '{}');
            localStorage.setItem('uiSettings', JSON.stringify({...settings, footerLayoutTweaks: {stock: {improveBar: true}}}));
        });
        await page.goto('/');
        await waitForCommandInput(page);
        await ensureGameSocket(page);
        await pushGmcp(page, 'char.state', {hp: 6, fatigue: 2, stuffed: 1, mana: 3, improve: 4});

        const block = page.locator('#char-state .footer-vitals');
        await expect(block.locator('.improve-bar')).toBeVisible();
        const right = (selector: string) => page.locator(selector).last().evaluate((el) => el.getBoundingClientRect().right);
        expect(await right('#char-state .footer-vitals .improve-bar')).toBeCloseTo(await right('#char-state .footer-vitals .vital'), 0);
        const border = (selector: string) => page.locator(selector).evaluate((el) => getComputedStyle(el).borderRightWidth);
        expect(await border('#char-state .footer-vitals')).toBe('1px');
        expect(await border('#char-state .footer-vitals .status-vitals')).toBe('0px');
    });

    test('a phone keeps the stock footer whatever the pick', async ({page}) => {
        await page.setViewportSize({width: 390, height: 800});
        await pickLayout(page, 'arkadia');
        await page.goto('/');
        await waitForCommandInput(page);
        await ensureGameSocket(page);
        await enterRoom(page);

        await expect(page.locator('#footer-chips.status-chips')).toBeAttached();
        await expect(page.locator('.footer-compass')).toHaveCount(0);
    });

    for (const colorTheme of ['default', 'forged']) for (const footerMode of [1, 2]) {
        test(`text bars never overlap in the Mudlet layout: ${colorTheme}, mode ${footerMode}`, async ({page}) => {
            await page.addInitScript((patch) => {
                const raw = localStorage.getItem('uiSettings');
                const settings = raw ? JSON.parse(raw) : {};
                localStorage.setItem('uiSettings', JSON.stringify({...settings, ...patch}));
            }, {colorTheme, footerMode, footerLayout: 'arkadia'});
            await page.setViewportSize({width: 1600, height: 800});
            await page.goto('/');
            await waitForCommandInput(page);
            await ensureGameSocket(page);
            await enterRoom(page);
            await pushGmcp(page, 'char.state', {
                hp: 2, fatigue: 5, stuffed: 1, encumbrance: 6, soaked: 2, mana: 5, improve: 7, form: 2, intox: 4, headache: 1, panic: 1,
            });
            const vitals = page.locator('#char-state-vitals .vital');
            await expect(vitals).toHaveCount(11);

            /** Pairs that overlap among the vitals' texts and what is beside them, and the vitals on the first line. */
            const measure = () => page.evaluate(() => {
                const inked = (el: Element) => {
                    // An exit cuts its own name short; the rest is the text itself, which may run out of its box.
                    if (el.matches('.footer-compass__exit')) return {name: el.textContent ?? '', box: el.getBoundingClientRect()};
                    const range = document.createRange();
                    range.selectNodeContents(el);
                    return {name: el.textContent ?? '', box: range.getBoundingClientRect()};
                };
                const all = [...document.querySelectorAll(
                    '#char-state .vital__label, #char-state .vital__text, .footer-compass__exit, #footer-chips .status-slot:not(:empty)',
                )].map(inked);
                const overlaps: string[] = [];
                all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
                    const x = Math.min(a.box.right, b.box.right) - Math.max(a.box.left, b.box.left);
                    const y = Math.min(a.box.bottom, b.box.bottom) - Math.max(a.box.top, b.box.top);
                    // Line boxes may brush against the line above; a real overlap covers the text.
                    if (x > 0.5 && y > 4) overlaps.push(`${a.name} / ${b.name}`);
                }));
                const tops = [...document.querySelectorAll('#char-state .vital')].map((el) => Math.round(el.getBoundingClientRect().top));
                return {overlaps, firstLine: tops.filter((top) => top === tops[0]).length};
            });

            // The set number where it fits, fewer where it does not, and back.
            await expect.poll(measure).toEqual({overlaps: [], firstLine: 4});
            await page.setViewportSize({width: 820, height: 800});
            await expect.poll(measure).toEqual({overlaps: [], firstLine: 2});
            await page.setViewportSize({width: 1280, height: 800});
            await expect.poll(measure).toMatchObject({overlaps: []});
            await page.setViewportSize({width: 1600, height: 800});
            await expect.poll(measure).toEqual({overlaps: [], firstLine: 4});
        });
    }
});
