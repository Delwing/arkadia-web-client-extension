import {expect, test} from './support/fixtures';
import type {Page} from '@playwright/test';
import {ensureGameSocket, submitCommand, waitForCommandInput, waitForOutputContaining} from './support/mocks';

const PLUGIN_URL = 'https://example.com/przelaczany.js';

async function openPlugins(page: Page) {
    await page.click('#menu-button');
    await page.click('#scripts-button');
    const modal = page.locator('#scripts-modal');
    await expect(modal).toBeVisible();
    return modal;
}

test('A plugin can be switched off, stays off after a reload and can be switched back on', async ({page}) => {
    let requests = 0;
    await page.route(`${PLUGIN_URL}**`, async (route) => {
        requests += 1;
        await route.fulfill({
            status: 200,
            contentType: 'application/javascript',
            body: `
                export async function init(api) {
                    api.aliases.register(/^\\/przelaczany$/, () => api.output.print('Plugin odpowiada'));
                    return {name: 'Przelaczany', version: '1.2.3', author: 'QA', description: 'Do wylaczania'};
                }`,
        });
    });

    await page.goto('/');
    await waitForCommandInput(page);
    await ensureGameSocket(page);

    let modal = await openPlugins(page);
    await modal.getByRole('button', {name: 'Dodaj plugin'}).click();
    await page.locator('.plugin-route', {hasText: 'Z adresu URL'}).click();
    const dialog = page.locator('.popup-dialog', {hasText: 'Dodaj skrypt z URL'}).last();
    await dialog.getByPlaceholder('URL skryptu').fill(PLUGIN_URL);
    await dialog.getByRole('button', {name: 'Dodaj', exact: true}).click();

    let card = modal.locator('.plugin-card', {hasText: PLUGIN_URL});
    await expect(card.getByText('Przelaczany', {exact: true})).toBeVisible();
    await expect(card.getByTitle('Przeładuj')).toBeVisible();

    await card.getByTitle('Wyłącz', {exact: true}).click();
    await expect(card.locator('.plugin-chip', {hasText: 'Wyłączony'})).toBeVisible();
    await expect(card.getByTitle('Przeładuj'), 'an off plugin has nothing to reload').toHaveCount(0);

    await page.reload();
    await waitForCommandInput(page);
    await ensureGameSocket(page);
    modal = await openPlugins(page);
    card = modal.locator('.plugin-card', {hasText: PLUGIN_URL});

    await expect(card.locator('.plugin-chip', {hasText: 'Wyłączony'}), 'should stay off').toBeVisible();
    await expect(card.getByText('Przelaczany', {exact: true}), 'should still say what it is').toBeVisible();
    await expect(card.getByText('v1.2.3')).toBeVisible();
    await expect(card.locator('.popup-spinner')).toHaveCount(0);
    await expect(card.getByTitle('Usuń')).toBeVisible();
    expect(requests, 'an off plugin is not even downloaded').toBe(1);

    await card.getByTitle('Włącz', {exact: true}).click();
    await expect(card.getByTitle('Wczytany'), 'should load without a page reload').toBeVisible();
    await expect(card.locator('.plugin-chip', {hasText: 'Wyłączony'})).toHaveCount(0);

    await page.keyboard.press('Escape');
    await expect(modal).toBeHidden();
    await submitCommand(page, '/przelaczany');
    await waitForOutputContaining(page, 'Plugin odpowiada');
});
