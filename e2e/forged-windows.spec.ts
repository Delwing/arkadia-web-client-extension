import {expect, test} from './support/fixtures';
import type {Locator, Page} from '@playwright/test';
import {ensureGameSocket, primeCharInfo, pushText, submitCommand, waitForCommandInput} from './support/mocks';

/**
 * Windows under the Forge theme: the plate paints the window, so its content is
 * see-through - except the split view's pane, which has to hide the scrollback
 * under it - and a narrow window's header grows by its actions' row.
 */

type Theme = 'forged' | 'default';

async function boot(page: Page, theme: Theme, layout?: object): Promise<void> {
    await page.setViewportSize({width: 1400, height: 900});
    await page.addInitScript(([colorTheme, layoutState]) => {
        localStorage.setItem('uiSettings', JSON.stringify({colorTheme}));
        if (layoutState) localStorage.setItem('layoutManagerState', layoutState);
    }, [theme, layout ? JSON.stringify(layout) : ''] as const);
    await page.goto('/');
    await waitForCommandInput(page);
    await ensureGameSocket(page);
    await primeCharInfo(page);
}

async function openWindow(page: Page, command: string, className: string): Promise<Locator> {
    await submitCommand(page, command);
    const panel = page.locator(`.floating-panel.${className}`);
    await expect(panel).toBeVisible();
    return panel;
}

/** Scrolls a scrollback up and returns its split pane. */
async function openSplit(page: Page, scroller: Locator): Promise<Locator> {
    // Appended lines hold off split-view detection for 250ms.
    await page.waitForTimeout(400);
    await scroller.hover();
    await page.mouse.wheel(0, -600);
    const pane = scroller.locator('.popup-split-bottom');
    await expect(pane).toBeVisible();
    return pane;
}

async function expectOpaque(pane: Locator): Promise<void> {
    const {color, opacity} = await pane.evaluate(el => {
        const style = getComputedStyle(el);
        return {color: style.backgroundColor, opacity: style.opacity};
    });
    // An opaque colour computes to rgb(); any transparency to rgba().
    expect(color).toMatch(/^rgb\(/);
    expect(opacity).toBe('1');
}

async function makeTranslucent(page: Page, panel: Locator): Promise<void> {
    const cog = panel.locator('.panel-button--settings');
    await cog.click();
    await page.locator('.window-settings input[type="range"]').fill('50');
    await cog.click();
    await expect(page.locator('.window-settings')).toBeHidden();
    await expect(panel.locator('[data-window-bg="translucent"]')).toBeVisible();
}

async function resizeTo(page: Page, panel: Locator, width: number): Promise<void> {
    const box = await panel.boundingBox();
    const edge = await panel.locator('.floating-panel__edge--e').boundingBox();
    if (!box || !edge) throw new Error('window is not on screen');
    const x = edge.x + edge.width / 2;
    const y = edge.y + edge.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + width - box.width, y, {steps: 5});
    await page.mouse.up();
    await expect.poll(async () => Math.round((await panel.boundingBox())?.width ?? 0)).toBe(width);
}

/** What sticks out of the header or lies over another control; empty when all fits. */
function headerFaults(panel: Locator): Promise<string[]> {
    return panel.evaluate(el => {
        const header = el.querySelector('.managed-panel__header')!;
        const content = el.querySelector('.managed-panel__content')!;
        const h = header.getBoundingClientRect();
        const faults: string[] = [];
        if (content.getBoundingClientRect().top < h.bottom - 0.5) faults.push('content under header');
        const controls = Array.from(header.querySelectorAll('button, .popup-segmented__item'))
            .map(c => ({name: c.textContent || c.className, box: c.getBoundingClientRect()}))
            .filter(c => c.box.width > 0);
        if (controls.length === 0) faults.push('no controls');
        controls.forEach(({name, box}, i) => {
            if (box.left < h.left - 0.5 || box.right > h.right + 0.5 || box.top < h.top - 0.5 || box.bottom > h.bottom + 0.5) {
                faults.push(`${name} outside the header`);
            }
            for (const other of controls.slice(i + 1)) {
                if (box.left < other.box.right - 1 && box.right > other.box.left + 1
                    && box.top < other.box.bottom - 1 && box.bottom > other.box.top + 1) {
                    faults.push(`${name} over ${other.name}`);
                }
            }
        });
        return faults;
    });
}

const headerHeight = async (panel: Locator) =>
    (await panel.locator('.managed-panel__header').boundingBox())!.height;

test.describe('Split pane hides the scrollback under it', () => {
    for (const theme of ['forged', 'default'] as const) {
        for (const translucent of [false, true]) {
            test(`Walka and Czat, ${theme} theme${translucent ? ', translucent window' : ''}`, async ({page}) => {
                await boot(page, theme);
                for (const [command, name, type] of [['/walkaw', 'combat', 'combat.avatar'], ['/chatw', 'chat', 'comm']]) {
                    const panel = await openWindow(page, command, `${name}-popup`);
                    if (translucent) await makeTranslucent(page, panel);
                    for (let i = 1; i <= 40; i++) await pushText(page, `Linia numer ${i}.`, {type});
                    const messages = panel.locator(`.${name}-popup__messages`);
                    await expect(messages).toContainText('Linia numer 40.');
                    await expectOpaque(await openSplit(page, messages));
                    await panel.locator('.panel-button--close').click();
                    await expect(panel).toHaveCount(0);
                }
            });
        }
    }

    test("a plugin's scrollback in the Forge theme", async ({page}) => {
        const url = 'https://example.com/scrollback-plugin.js';
        await page.route(`${url}**`, route => route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: `
                export async function init(api) {
                    api.aliases.register(/^\\/pscroll$/, () => {
                        const list = document.createElement('div');
                        list.className = 'plugin-lines';
                        list.style.cssText = 'height:200px;overflow-y:auto;padding:0 8px';
                        for (let i = 1; i <= 60; i++) {
                            const line = document.createElement('div');
                            line.textContent = 'Linia ' + i;
                            list.append(line);
                        }
                        api.ui.createPopup('Przewijak', list, { initialWidth: 400, initialHeight: 260 });
                        api.ui.attachScrollback(list);
                    });
                    return { name: 'Scrollback Test', version: '1.0.0' };
                }
                export async function destroy() {}
            `,
        }));
        await boot(page, 'forged');

        await page.click('#menu-button');
        await page.click('#scripts-button');
        const modal = page.locator('#scripts-modal');
        await modal.getByRole('button', {name: 'Dodaj plugin'}).click();
        await page.locator('.plugin-route', {hasText: 'Z adresu URL'}).click();
        const dialog = page.locator('.popup-dialog', {hasText: 'Dodaj skrypt z URL'}).last();
        await dialog.getByPlaceholder('URL skryptu').fill(url);
        await dialog.getByRole('button', {name: 'Dodaj', exact: true}).click();
        await expect(modal.getByText('Scrollback Test')).toBeVisible();
        await modal.locator('.app-modal__close').first().click();
        await expect(modal).toBeHidden();

        await submitCommand(page, '/pscroll');
        const list = page.locator('.plugin-lines');
        await expect(list).toBeVisible();
        await expectOpaque(await openSplit(page, list));
    });
});

/** The title bar hides what is under the window; the panel and its content do not. */
async function expectOnlyHeaderOpaque(panel: Locator): Promise<void> {
    await expectOpaque(panel.locator('.managed-panel__header'));
    const backgrounds = await panel.evaluate(el =>
        [el, el.querySelector('.managed-panel__content')!].map(e => {
            const style = getComputedStyle(e);
            return {color: style.backgroundColor, image: style.backgroundImage};
        }));
    for (const {color, image} of backgrounds) {
        expect(color).toMatch(/^rgba\(/);
        expect(image).toBe('none');
    }
}

test.describe('Title bar of a translucent Forge window is opaque', () => {
    test('floating, one row and stacked', async ({page}) => {
        await boot(page, 'forged');
        const panel = await openWindow(page, '/chatw', 'chat-popup');
        const header = panel.locator('.managed-panel__header');
        await makeTranslucent(page, panel);

        await resizeTo(page, panel, 900);
        await expect(header).not.toHaveClass(/managed-panel__header--stacked/);
        await expectOnlyHeaderOpaque(panel);

        await resizeTo(page, panel, 220);
        await expect(header).toHaveClass(/managed-panel__header--stacked/);
        await expectOnlyHeaderOpaque(panel);
    });

    test('docked and tabbed', async ({page}) => {
        const record = (id: string, extra: object) => ({
            id, title: id, visible: true, x: 0, y: 0, width: 300, height: 300, zIndex: 1, dockOrder: 0, dockFlex: 1, ...extra,
        });
        const tabs = {docked: 'left', dockGroup: 'tabs'};
        const windows = {
            'popup:herb': record('popup:herb', {docked: 'right'}),
            'popup:zabici2': record('popup:zabici2', {...tabs, tabOrder: 0, isActiveTab: true}),
            'popup:poczta': record('popup:poczta', {...tabs, tabOrder: 1, isActiveTab: false}),
        };
        await boot(page, 'forged', {
            enabled: true,
            enabledPanels: {objectList: false},
            windows,
            dockExtents: {left: 400, right: 400},
            popupPanels: Object.fromEntries(Object.keys(windows).map(id =>
                [id, {settings: {'window.background': '#20304080'}}])),
            builtInPanels: {},
        });
        for (const panel of [page.locator('.docked-panel[class*="docked-panel--popup:herb"]'), page.locator('.tab-group-panel')]) {
            await expect(panel).toBeVisible();
            await expectOnlyHeaderOpaque(panel);
        }
    });
});

/** Fills and opens a window tall enough in rows to scroll; returns it at a height that makes it. */
async function openLongList(page: Page, name: 'enemy' | 'kills'): Promise<Locator> {
    for (const letter of 'abcdefghijklmnopqrst') {
        await pushText(page, name === 'kills' ? `Zabiles ork${letter}.` : [
            `Ogladasz dokladnie szkieletowatego formita${letter}.`,
            `Wydaje ci sie, ze jestes duzo silniejsza (-5), duzo lepiej zbudowana (-5) i duzo zreczniejsza (-5) niz szkieletowaty formit${letter}.`,
            'Twoje doswiadczenie i umiejetnosci podpowiadaja ci, ze jest on wyjatkowo odporny na kwas i magie zycia oraz wrazliwy na zywiol ognia.',
        ].join('\n'));
    }
    const [command, className] = name === 'kills' ? ['/zabici2w', 'zabici2-popup'] : ['/odpornosci', 'enemy-res-popup'];
    const panel = await openWindow(page, command, className);
    await page.addStyleTag({content: `.floating-panel.${className} { height: 340px !important; }`});
    return panel;
}

test.describe('Sticky heads hide the rows scrolled under them', () => {
    for (const [name, title, heads, row] of [
        ['enemy', 'Odporności', 'thead th', 'tbody tr'],
        ['kills', 'Zabici', '.kill-list__head, .kill-list__group', '.kill-list__row'],
    ] as const) {
        for (const theme of ['forged', 'default'] as const) {
            for (const translucent of [false, true]) {
                test(`${title}, ${theme} theme${translucent ? ', translucent window' : ''}`, async ({page}) => {
                    await boot(page, theme);
                    const panel = await openLongList(page, name);
                    if (translucent) await makeTranslucent(page, panel);

                    const firstRow = panel.locator(row).first();
                    const before = (await firstRow.boundingBox())!;
                    await panel.locator(row).nth(1).hover();
                    await page.mouse.wheel(0, 60);
                    await expect.poll(async () => (await firstRow.boundingBox())!.y).toBeLessThan(before.y - 30);

                    const all = await panel.locator(heads).all();
                    expect(all.length).toBeGreaterThan(1);
                    for (const head of all) {
                        // The Forge head turns solid with the scroll, a frame later.
                        await expect(head).toHaveCSS('background-color', /^rgb\(/);
                        await expectOpaque(head);
                    }
                });
            }
        }
    }

    test('a Forge head at rest shows the plate itself', async ({page}) => {
        await boot(page, 'forged');
        const panel = await openLongList(page, 'kills');
        await expect(panel.locator('.kill-list__head')).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)');
    });

    for (const theme of ['forged', 'default'] as const) test(`no row shows above or between the heads of Odporności, ${theme} theme`, async ({page}) => {
        await boot(page, theme);
        const panel = await openLongList(page, 'enemy');
        // Bright rows under dark heads, which end where the name's cell does.
        await page.addStyleTag({content: '.enemy-res-table tbody td { background: #f0f !important; }'});
        const scroller = panel.locator('.enemy-res-content');
        await scroller.evaluate(el => { el.scrollTop = 250; });
        const top = (await scroller.boundingBox())!;
        const name = (await panel.locator('.enemy-res-name-head').boundingBox())!;
        const shot = await page.screenshot({clip: {x: top.x, y: top.y, width: top.width, height: name.y + name.height - top.y - 2}});
        const leaked = await page.evaluate(async src => {
            const image = new Image();
            image.src = src;
            await image.decode();
            const canvas = new OffscreenCanvas(image.width, image.height).getContext('2d')!;
            canvas.drawImage(image, 0, 0);
            const {data} = canvas.getImageData(0, 0, image.width, image.height);
            let run = 0;
            let widest = 0;
            for (let i = 0; i < data.length; i += 4) {
                run = data[i] > 110 ? run + 1 : 0;
                widest = Math.max(widest, run);
            }
            return widest;
        }, `data:image/png;base64,${shot.toString('base64')}`);
        // The strokes of the labels are bright too, but short.
        expect(leaked).toBeLessThanOrEqual(12);
    });
});

test.describe('Forge window headers hold their buttons at any width', () => {
    for (const [title, command, className] of [
        ['Zioła', '/ziola', 'herb-window'],
        ['Walka', '/walkaw', 'combat-popup'],
        ['Czat', '/chatw', 'chat-popup'],
    ]) {
        test(`floating ${title}`, async ({page}) => {
            await boot(page, 'forged');
            const panel = await openWindow(page, command, className);
            const header = panel.locator('.managed-panel__header');

            await resizeTo(page, panel, 900);
            await expect(header).not.toHaveClass(/managed-panel__header--stacked/);
            expect(await headerHeight(panel)).toBe(38);

            // 150px is as narrow as a window can be dragged.
            for (const width of [420, 300, 220, 150]) {
                await resizeTo(page, panel, width);
                await expect.poll(() => headerFaults(panel), `${title} at ${width}px`).toEqual([]);
            }
            await expect(header).toHaveClass(/managed-panel__header--stacked/);
            expect(await headerHeight(panel)).toBeGreaterThan(38);

            await resizeTo(page, panel, 900);
            await expect(header).not.toHaveClass(/managed-panel__header--stacked/);
            expect(await headerHeight(panel)).toBe(38);
        });
    }

    for (const width of [300, 150, 110]) {
        test(`docked windows and tabs, ${width}px`, async ({page}) => {
            const ids = ['popup:herb', 'popup:combat', 'popup:chat', 'map'];
            const record = (id: string, dockOrder: number, extra = {}) => ({
                id, title: id, visible: true, x: 0, y: 0, width: 300, height: 300, zIndex: 1, dockOrder, dockFlex: 1, ...extra,
            });
            await boot(page, 'forged', {
                enabled: true,
                enabledPanels: {objectList: false},
                windows: Object.fromEntries([
                    ...ids.map((id, i) => [id, record(id, i, {docked: 'right'})]),
                    ...['popup:zabici2', 'popup:poczta'].map((id, i) =>
                        [id, record(id, i, {docked: 'left', dockGroup: 'tabs', tabOrder: i, isActiveTab: i === 0})]),
                ]),
                dockExtents: {left: width, right: width},
                popupPanels: {},
                builtInPanels: {},
            });
            for (const id of ids) {
                const panel = page.locator(`.docked-panel[class*="docked-panel--${id}"]`);
                await expect(panel).toBeVisible();
                await expect.poll(() => headerFaults(panel), id).toEqual([]);
            }
            const tabs = page.locator('.tab-group-panel');
            await expect(tabs).toBeVisible();
            await expect(tabs.locator('.tab-group-tabbar')).toHaveClass(/tab-group-tabbar--stacked/);
            const bar = await tabs.locator('.tab-group-tabbar').boundingBox();
            const actions = await tabs.locator('.tab-group-custom-actions').boundingBox();
            const content = await tabs.locator('.managed-panel__content').boundingBox();
            expect(actions!.y + actions!.height).toBeLessThanOrEqual(bar!.y + bar!.height + 0.5);
            expect(content!.y).toBeGreaterThanOrEqual(bar!.y + bar!.height - 0.5);
            for (const item of await tabs.locator('.tab-group-custom-actions .popup-segmented__item').all()) {
                const box = (await item.boundingBox())!;
                expect(box.x + box.width).toBeLessThanOrEqual(bar!.x + bar!.width);
                expect(box.y + box.height).toBeLessThanOrEqual(bar!.y + bar!.height);
            }
        });
    }
});
