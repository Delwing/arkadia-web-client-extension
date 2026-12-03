import {mkdirSync, writeFileSync} from 'node:fs';
import {createRequire} from 'node:module';
import {join} from 'node:path';
import {expect, test} from './support/fixtures';
import {ensureGameSocket, pushGmcp, waitForCharacter, waitForCommandInput, waitForOutputContaining} from './support/mocks';

const require = createRequire(import.meta.url);

test.use({freshProfile: true});

async function sqlite(build: (db: any) => void): Promise<Buffer> {
    const initSqlJs = require('sql.js');
    const SQL = await initSqlJs();
    const db = new SQL.Database();
    build(db);
    const bytes = db.export();
    db.close();
    return Buffer.from(bytes);
}

/** Database_counterdaysum.db: day sums per character and mob. */
const killDb = () => sqlite((db) => {
    db.run('CREATE TABLE counter2_daysum (_row_id INTEGER PRIMARY KEY, year INTEGER, month INTEGER, day INTEGER, type TEXT, character TEXT, amount INTEGER)');
    db.run('INSERT INTO counter2_daysum (year, month, day, type, character, amount) VALUES (2024, \'05\', \'09\', \'orka\', \'Nowicjusz\', 4)');
});

/** Database_improvee.db: one row per improvement. */
const improveDb = () => sqlite((db) => {
    db.run('CREATE TABLE improvee (_row_id INTEGER PRIMARY KEY, character TEXT, year INTEGER, month INTEGER, day INTEGER, val INTEGER)');
    db.run('INSERT INTO improvee (character, year, month, day, val) VALUES (\'Nowicjusz\', 2024, 5, 9, 3)');
    db.run('INSERT INTO improvee (character, year, month, day, val) VALUES (\'Nowicjusz\', 2024, 5, 10, 2)');
});

test('a new player picks a theme and the connection, then the wizard stays closed', async ({page}) => {
    // Not waitForCommandInput yet: its Escape would close the wizard.
    await page.goto('/');

    const wizard = page.locator('#first-run-modal');
    await expect(wizard, 'should open on a browser with no client data').toBeVisible();
    await expect(wizard.locator('img[alt="Dargoth Client"]'), 'should greet with the logo').toBeVisible();

    // A tile is the choice and the step forward at once.
    await wizard.locator('[data-origin="new"]').click();
    await expect(wizard).toContainText('Wygląd i połączenie');

    // Kuźnia hides the page behind its login screen: the wizard must stay over it.
    await wizard.locator('[data-theme="forged"]').click();
    await expect(page.locator('body')).toHaveClass(/theme-forged/);
    await expect(wizard.locator('#first-run-themes'), 'should stay visible over the Kuźnia login').toBeVisible();

    await wizard.locator('[data-theme="icy"]').click();
    await expect(page.locator('body'), 'should apply the theme at once').toHaveClass(/theme-icy/);

    await wizard.locator('#first-run-mode').getByText('Proxy').click();
    await expect(page.locator('#proxy-mode-proxy'), 'the login card should show the mode picked in the wizard').toHaveClass(/is-on/);

    await wizard.locator('#first-run-next').click();
    await expect(wizard.locator('#first-run-summary')).toContainText('Motyw: Icy');
    await expect(wizard.locator('#first-run-summary')).toContainText('Połączenie: Proxy');

    await wizard.locator('#first-run-finish').click();
    await expect(wizard).toBeHidden();

    await page.reload();
    await waitForCommandInput(page);
    await expect(page.locator('body'), 'the theme should be kept').toHaveClass(/theme-icy/);
    await expect(page.locator('#first-run-modal'), 'should not open a second time').toBeHidden();
});

test('imports a Mudlet profile folder, postępy wait for the character to log in', async ({page}) => {
    test.slow();
    await page.goto('/');

    const wizard = page.locator('#first-run-modal');
    await expect(wizard).toBeVisible();
    await wizard.locator('[data-origin="import"]').click();

    // A Mudlet profile folder: two of the four databases, among other files.
    const profile = test.info().outputPath('Arkadia');
    mkdirSync(join(profile, 'map'), {recursive: true});
    writeFileSync(join(profile, 'Database_counterdaysum.db'), await killDb());
    writeFileSync(join(profile, 'Database_improvee.db'), await improveDb());
    writeFileSync(join(profile, 'map', 'map.dat'), 'x');
    await page.setInputFiles('#first-run-folder-input', profile);

    const files = wizard.locator('#first-run-mudlet-files');
    await expect(files, 'should name the profile and find two of the four databases').toContainText('Arkadiaznaleziono 2 z 4 plików');
    await expect(files.locator('[data-kind="multibinds"]')).toContainText('brak');
    await expect(files.locator('[data-kind="postepy"]')).toContainText('po zalogowaniu');

    await wizard.locator('#first-run-import').click();
    await expect(files.locator('[data-kind="zabici"]'), 'should import the kills').toContainText('4 zabitych (Nowicjusz)');
    await expect(files.locator('[data-kind="postepy"]'), 'should keep postępy for the first login').toContainText('trafią do licznika przy pierwszym logowaniu (Nowicjusz)');

    await wizard.locator('#first-run-next').click();
    await wizard.locator('#first-run-next').click();
    await expect(wizard.locator('#first-run-summary')).toContainText('Zaimportowano: Zabici, Postępy');
    await wizard.locator('#first-run-finish').click();
    await expect(wizard).toBeHidden();

    await waitForCommandInput(page);
    await ensureGameSocket(page);
    await pushGmcp(page, 'char.info', {name: 'Nowicjusz', object_num: 70301});
    await waitForCharacter(page, 'Nowicjusz');
    await waitForOutputContaining(page, 'Zaimportowano postepy z Mudleta: 2 dni (5 postepow).');
});
