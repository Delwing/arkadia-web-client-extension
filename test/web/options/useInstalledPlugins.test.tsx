// @vitest-environment jsdom
import { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ loaded: [] as unknown[] }));

vi.mock('@client/main', () => ({ getPluginManager: () => ({ getLoadedPlugins: () => mocks.loaded }) }));
vi.mock('@shared/marketplace/registryClient.ts', async (original) => ({
    ...(await original<typeof import('@shared/marketplace/registryClient.ts')>()),
    fetchRegistrySummaries: vi.fn(async () => new Map([['katalogowy', { slug: 'katalogowy', latestVersion: '2.0.0' }]])),
    reportRegistryInstall: vi.fn(),
}));

import { deletePluginScript, storePluginScript } from '@client/utils/pluginStorage';
import { disablePlugin, isPluginDisabled } from '@modules/core/disabledPlugins';
import { globalStorage } from '@modules/core/storage';
import { registryBundleUrl } from '@shared/marketplace/registryClient.ts';
import ScriptsInstalled from '@web/options/ScriptsInstalled';
import { useInstalledPlugins } from '@web/options/useInstalledPlugins';

const PLAIN = 'https://example.com/a.js';
const PINNED = registryBundleUrl('katalogowy', '1.0.0');
const LATEST = registryBundleUrl('katalogowy', 'latest');
const LOCAL = 'stored_abc_1';

describe('useInstalledPlugins: switching plugins off', () => {
    let container: HTMLDivElement;
    let root: Root;
    let hook: ReturnType<typeof useInstalledPlugins>;

    function Panel() {
        hook = useInstalledPlugins();
        return (
            <ScriptsInstalled
                plugins={hook.plugins}
                search=""
                catalogError={null}
                onUpdate={hook.updateFromRegistry}
                onRemove={hook.remove}
                onToggle={hook.setEnabled}
                onReload={hook.reload}
                onBrowseCatalog={() => {}}
            />
        );
    }

    const settle = () => act(() => new Promise<void>(resolve => { setTimeout(resolve, 60); }));
    const render = async () => {
        await act(async () => root.render(<Panel />));
        await settle();
    };
    const click = async (title: string) => {
        await act(async () => container.querySelector<HTMLElement>(`[title="${title}"]`)!.click());
        await settle();
    };

    beforeEach(() => {
        localStorage.clear();
        mocks.loaded = [];
        container = document.createElement('div');
        document.body.appendChild(container);
        root = createRoot(container);
    });

    afterEach(async () => {
        act(() => root.unmount());
        container.remove();
        await deletePluginScript(LOCAL);
    });

    it('shows an off plugin with the details it had while running, and no reload', async () => {
        globalStorage.set('scripts', [PLAIN]);
        mocks.loaded = [{ url: PLAIN, status: 'loaded', info: { name: 'Plugin A', version: '1.2.3', description: 'Opis' } }];
        await render();
        expect(container.querySelector('[title="Przeładuj"]')).not.toBeNull();

        await click('Wyłącz');
        expect(isPluginDisabled(PLAIN)).toBe(true);
        expect(globalStorage.get('scripts')).toEqual([PLAIN]);
        expect(hook.plugins[0]).toMatchObject({ status: 'disabled', name: 'Plugin A', version: '1.2.3', description: 'Opis' });
        expect(container.querySelector('.plugin-card--off')).not.toBeNull();
        expect(container.querySelector('.popup-spinner')).toBeNull();
        expect(container.querySelector('[title="Przeładuj"]')).toBeNull();
        expect(container.querySelector('[title="Usuń"]')).not.toBeNull();

        await click('Włącz');
        expect(isPluginDisabled(PLAIN)).toBe(false);
        expect(hook.plugins[0].status).toBe('loaded');
    });

    it('keeps the off state through an update and an install of another version', async () => {
        globalStorage.set('scripts', [PINNED]);
        disablePlugin(PINNED, { name: 'Katalogowy', version: '1.0.0' });
        await render();
        expect(hook.plugins[0].updateVersion).toBe('2.0.0');

        await act(async () => hook.updateFromRegistry('katalogowy'));
        await settle();
        expect(globalStorage.get('scripts')).toEqual([LATEST]);
        expect(hook.plugins[0]).toMatchObject({ id: LATEST, status: 'disabled', name: 'Katalogowy', version: '2.0.0' });

        await act(async () => hook.installFromRegistry('katalogowy', '1.0.0'));
        await settle();
        expect(hook.plugins[0]).toMatchObject({ id: PINNED, status: 'disabled', version: '1.0.0' });
    });

    it.each([
        ['a URL plugin', PLAIN, () => hook.remove(PLAIN)],
        ['a catalogue plugin', PINNED, () => hook.remove(PINNED)],
        ['a catalogue plugin by slug', PINNED, () => hook.uninstallFromRegistry('katalogowy')],
        ['a local plugin', LOCAL, () => hook.remove(LOCAL)],
    ])('clears the off state when %s is removed', async (_name, id, remove) => {
        if (id === LOCAL) await storePluginScript(LOCAL, 'code', { name: 'Lokalny', version: '1.0.0' });
        else globalStorage.set('scripts', [id]);
        disablePlugin(id);
        await render();
        expect(hook.plugins[0].status).toBe('disabled');

        await act(async () => { await remove(); });
        await settle();
        expect(hook.plugins).toEqual([]);
        expect(isPluginDisabled(id)).toBe(false);
    });

    it('starts a fresh install switched on despite a leftover off state', async () => {
        disablePlugin(LATEST);
        await render();
        await act(async () => hook.installFromRegistry('katalogowy'));
        expect(isPluginDisabled(LATEST)).toBe(false);
    });
});
