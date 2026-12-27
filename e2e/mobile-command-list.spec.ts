import { expect, test } from './support/fixtures';
import { ensureGameSocket, getCommandLog, resetCommandLog, waitForCommandInput } from './support/mocks';
import { openSettings, SETTINGS_SAVE } from './support/settings';

test.use({ hasTouch: true });

test('only the custom command list offers the auto-close setting', async ({ page }) => {
    await page.goto('/');
    await waitForCommandInput(page);
    await ensureGameSocket(page);
    const modal = await openSettings(page, 'ui-mobile-buttons');
    await modal.locator('#mobile-buttons-preview-solo [data-button-id="button-1"]').click();
    const config = modal.locator('.mobile-button-config');
    const macro = config.locator('.mobile-button-macro');
    const closeOption = config.getByLabel('Zamknij listę po wybraniu komendy');
    await macro.selectOption('commandList');
    await expect(closeOption).toBeChecked();
    for (const type of ['zList', 'zaList', 'wList', 'przeList', 'idzList', 'command']) {
        await macro.selectOption(type);
        await expect(closeOption).toHaveCount(0);
    }
});

for (const autoClose of [true, false]) {
    test(`save and reorder commands, then ${autoClose ? 'close after one choice' : 'keep the list open for more choices'}`, async ({ page }) => {
        await page.goto('/');
        await waitForCommandInput(page);
        await ensureGameSocket(page);
        const modal = await openSettings(page, 'ui-mobile-buttons');
        await modal.locator('#mobile-buttons-preview-solo [data-button-id="button-1"]').click();
        const config = modal.locator('.mobile-button-config');
        const closeOption = config.getByLabel('Zamknij listę po wybraniu komendy');
        await config.locator('.mobile-button-macro').selectOption('commandList');
        await expect(closeOption).toBeChecked();
        if (!autoClose) await closeOption.uncheck();
        await config.locator('.mobile-button-label').fill('Menu');
        for (const command of ['zerknij', 'stan', 'ekwipunek']) {
            await config.getByText('+ Dodaj komendę').click();
            await config.getByPlaceholder('Komenda', { exact: true }).last().fill(command);
        }
        await config.getByTitle('Usuń komendę').nth(1).click();
        await config.getByPlaceholder('Etykieta (opcjonalna)').last().fill('Sprzęt');
        await config.getByTitle('W górę').last().click();
        await config.locator('.mobile-button-config__close').click();
        await page.locator(SETTINGS_SAVE).click();
        await expect(modal).toBeHidden();

        await page.setViewportSize({ width: 390, height: 844 });
        await page.reload();
        await waitForCommandInput(page);
        await ensureGameSocket(page);
        await resetCommandLog(page);
        const trigger = page.locator('#mobile-direction-buttons #button-1');
        await expect(trigger).toHaveText('Menu');
        const list = page.locator('.mobile-command-list');
        await trigger.tap();
        await expect(list.locator('button')).toHaveText(['Sprzęt', 'zerknij']);
        await trigger.tap();
        await expect(list).toBeHidden();
        expect(await getCommandLog(page)).toEqual([]);
        await trigger.tap();
        await list.getByText('Sprzęt').tap();
        await expect.poll(() => getCommandLog(page)).toEqual(['ekwipunek']);
        if (!autoClose) {
            await expect(list).toBeVisible();
            await list.getByText('zerknij').tap();
            await expect.poll(() => getCommandLog(page)).toEqual(['ekwipunek', 'zerknij']);
            await expect(list).toBeVisible();
            await trigger.tap();
        }
        await expect(list).toBeHidden();
    });
}

test('long lists scroll independently and buttons have separate menus', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.addInitScript(() => {
        const commandList = Array.from({ length: 25 }, (_, i) => ({ label: 'Opcja ' + i, command: 'powiedz ' + i }));
        const buttons = {
            'button-1': { macroType: 'commandList', label: 'A', commandList },
            'button-2': {
                macroType: 'commandList', label: 'B', commandList: [{ command: 'zerknij' }],
                holdEnabled: true, hold: { macroType: 'command', command: 'ekwipunek' },
            },
        };
        localStorage.setItem('mobileButtonSettings', JSON.stringify({ solo: { buttons } }));
    });
    await page.goto('/');
    await waitForCommandInput(page);
    await ensureGameSocket(page);
    await resetCommandLog(page);
    const list = page.locator('.mobile-command-list');
    await page.locator('#mobile-direction-buttons #button-2').tap();
    await expect(list.locator('button')).toHaveText(['zerknij']);
    await page.touchscreen.tap(10, 10);
    await expect(list).toBeHidden();
    await page.locator('#mobile-direction-buttons #button-1').tap();
    await expect(list.locator('button')).toHaveCount(25);
    await expect(list.locator('button').last()).not.toBeInViewport();
    await list.locator('button').last().tap();
    await expect.poll(() => getCommandLog(page)).toEqual(['powiedz 24']);
});

test('a wide menu leaves its trigger tappable on a narrow phone', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 568 });
    await page.addInitScript(() => {
        const buttons = {
            'button-3': {
                macroType: 'commandList', label: 'Menu',
                commandList: [{ label: 'Bardzo długa etykieta pozycji na liście własnych komend', command: 'zerknij' }],
            },
        };
        localStorage.setItem('mobileButtonSettings', JSON.stringify({ solo: { buttons } }));
    });
    await page.goto('/');
    await waitForCommandInput(page);
    await ensureGameSocket(page);
    await resetCommandLog(page);
    const trigger = page.locator('#mobile-direction-buttons #button-3');
    const list = page.locator('.mobile-command-list');
    await trigger.tap();
    await expect(list).toBeInViewport({ ratio: 1 });
    const box = (await trigger.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(list).toBeHidden();
    expect(await getCommandLog(page)).toEqual([]);
});

test('keyboard height changes reposition the open menu, while a width change closes it', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 450 });
    await page.addInitScript(() => {
        const commandList = Array.from({ length: 8 }, (_, i) => ({ command: 'powiedz ' + i }));
        const buttons = { 'button-1': { macroType: 'commandList', label: 'Menu', commandList } };
        localStorage.setItem('mobileButtonSettings', JSON.stringify({ solo: { buttons } }));
    });
    await page.goto('/');
    await waitForCommandInput(page);
    await ensureGameSocket(page);
    await resetCommandLog(page);
    const trigger = page.locator('#mobile-direction-buttons #button-1');
    const list = page.locator('.mobile-command-list');
    await page.locator('#message-input').focus();
    await trigger.tap();
    await expect(list).toBeInViewport({ ratio: 1 });
    const initialTop = (await list.boundingBox())!.y;

    // Hiding the soft keyboard restores the viewport height after the tap.
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(async () => (await list.boundingBox())?.y).toBeGreaterThan(initialTop);
    await expect(list).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 390, height: 450 });
    await expect(list).toBeInViewport({ ratio: 1 });
    await page.setViewportSize({ width: 844, height: 390 });
    await expect(list).toBeHidden();
    expect(await getCommandLog(page)).toEqual([]);
});

test('existing lists, direct commands and long presses keep their actions', async ({ page }) => {
    await page.addInitScript(() => {
        // The built-in walking list opens to the left of the pad.
        localStorage.setItem('mobileButtonsPosition', JSON.stringify({ x: 200, y: 120, origin: 'left' }));
        const buttons = {
            'button-1': {
                macroType: 'commandList', label: 'Menu', commandList: [{ command: 'zerknij' }],
                holdEnabled: true, hold: { macroType: 'command', command: 'ekwipunek' },
            },
            'button-2': { macroType: 'command', label: 'Stan', command: 'stan' },
            'button-3': { macroType: 'idzList', label: 'Idź' },
        };
        localStorage.setItem('mobileButtonSettings', JSON.stringify({ solo: { buttons }, locked: true }));
    });
    await page.goto('/');
    await waitForCommandInput(page);
    await ensureGameSocket(page);
    await resetCommandLog(page);
    const menu = page.locator('#mobile-direction-buttons #button-1');
    const list = page.locator('.mobile-command-list');
    await page.locator('#mobile-direction-buttons #button-3').click();
    await expect(page.locator('#idz-buttons-list')).toBeVisible();
    await page.locator('#idz-buttons-list button').first().click();
    await expect(page.locator('#idz-buttons-list')).toBeVisible();
    await expect.poll(() => getCommandLog(page)).toEqual(['idz niespiesznie']);
    await resetCommandLog(page);
    await menu.click();
    await expect(page.locator('#idz-buttons-list')).toBeHidden();
    await expect(list).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(list).toBeHidden();
    await menu.click();
    await expect(list).toBeVisible();
    await menu.click({ delay: 600 });
    await expect(list).toBeHidden();
    await page.locator('#mobile-direction-buttons #button-2').click();
    await expect.poll(() => getCommandLog(page)).toEqual(['ekwipunek', 'stan']);
});
