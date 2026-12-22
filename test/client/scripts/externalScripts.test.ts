import { beforeEach, describe, expect, it, vi, type Mock } from 'vitest';

vi.mock('@client/PluginApi', () => ({
    PluginApiImpl: class {
        setPluginName() {}
        cleanup() {}
    },
}));

import type Client from '@client/Client';
import { PluginManager } from '@client/PluginManager';
import initExternalScripts from '@client/scripts/externalScripts';
import { deletePluginScript, getAllStoredPluginIds, storePluginScript } from '@client/utils/pluginStorage';
import { disablePlugin, enablePlugin, isPluginDisabled } from '@modules/core/disabledPlugins';
import { globalStorage } from '@modules/core/storage';
import { registryBundleUrl } from '@shared/marketplace/registryClient.ts';

const URL_A = 'https://example.com/a.js';
const URL_B = 'https://example.com/b.js';
const LOCAL = 'stored_abc_1';

interface FakeModule { init: Mock; destroy: Mock }

let modules: Map<string, FakeModule>;
let download: Mock<(id: string) => Promise<void>>;

function moduleOf(id: string): FakeModule {
    let module = modules.get(id);
    if (!module) {
        module = { init: vi.fn(async () => ({ name: id, version: '1.0.0' })), destroy: vi.fn() };
        modules.set(id, module);
    }
    return module;
}

/** Long enough for IndexedDB reads and the promise chains behind them. */
const settle = () => new Promise(resolve => setTimeout(resolve, 60));

function deferred() {
    let resolve!: () => void;
    const promise = new Promise<void>(done => { resolve = done; });
    return { promise, resolve };
}

const start = () => initExternalScripts({} as Client);
const running = (manager: PluginManager) => manager.getLoadedPlugins().map(plugin => plugin.url).sort();

describe('externalScripts: plugins that are switched off', () => {
    beforeEach(async () => {
        // The managers of earlier tests stay subscribed otherwise.
        (globalStorage as unknown as { listeners: Map<string, unknown> }).listeners.clear();
        localStorage.clear();
        for (const id of await getAllStoredPluginIds()) await deletePluginScript(id);
        modules = new Map();
        download = vi.fn(async () => {});
        vi.restoreAllMocks();
        vi.spyOn(console, 'log').mockImplementation(() => {});
        const load = async (id: string) => {
            await download(id);
            return moduleOf(id);
        };
        const prototype = PluginManager.prototype as unknown as Record<'loadAsModule' | 'loadStoredPlugin', typeof load>;
        vi.spyOn(prototype, 'loadAsModule').mockImplementation(load);
        vi.spyOn(prototype, 'loadStoredPlugin').mockImplementation(load);
    });

    it('loads everything when nothing was ever switched off', async () => {
        await storePluginScript(LOCAL, 'code');
        globalStorage.set('scripts', [URL_A, URL_B]);
        const manager = start();
        await settle();
        expect(running(manager)).toEqual([URL_A, URL_B, LOCAL].sort());
    });

    it('does not load an off plugin at start, whatever its source', async () => {
        const registry = registryBundleUrl('katalogowy', '1.0.0');
        await storePluginScript(LOCAL, 'code');
        globalStorage.set('scripts', [URL_A, URL_B, registry]);
        disablePlugin(URL_A);
        disablePlugin(registry);
        disablePlugin(LOCAL);
        const manager = start();
        await settle();
        expect(running(manager)).toEqual([URL_B]);
        expect(moduleOf(URL_A).init).not.toHaveBeenCalled();
    });

    it.each([['URL', URL_A], ['local', LOCAL]])('unloads a %s plugin when it is switched off and loads it when switched on', async (_source, id) => {
        await storePluginScript(LOCAL, 'code');
        globalStorage.set('scripts', [URL_A]);
        const manager = start();
        await settle();

        disablePlugin(id);
        await settle();
        expect(manager.isLoaded(id)).toBe(false);
        expect(moduleOf(id).destroy).toHaveBeenCalledTimes(1);

        enablePlugin(id);
        await settle();
        expect(manager.getPlugin(id)?.status).toBe('loaded');
        expect(moduleOf(id).init).toHaveBeenCalledTimes(2);
    });

    it('keeps an off catalogue plugin off when its version changes', async () => {
        globalStorage.set('scripts', [registryBundleUrl('katalogowy', '1.0.0')]);
        const manager = start();
        await settle();
        disablePlugin(registryBundleUrl('katalogowy', '1.0.0'));
        globalStorage.set('scripts', [registryBundleUrl('katalogowy', 'latest')]);
        await settle();
        expect(running(manager)).toEqual([]);
        expect(isPluginDisabled(registryBundleUrl('katalogowy', '2.0.0'))).toBe(true);
    });

    it('does not start a plugin switched off while its code was downloading', async () => {
        const gate = deferred();
        download.mockImplementation(() => gate.promise);
        globalStorage.set('scripts', [URL_A]);
        const manager = start();
        disablePlugin(URL_A);
        await settle();
        expect(manager.isLoaded(URL_A)).toBe(false);
        gate.resolve();
        await settle();
        expect(manager.isLoaded(URL_A)).toBe(false);
        expect(moduleOf(URL_A).init).not.toHaveBeenCalled();
    });

    it('destroys a plugin switched off while its init was running', async () => {
        const gate = deferred();
        moduleOf(URL_A).init.mockImplementation(async () => {
            await gate.promise;
            return { name: 'A', version: '1.0.0' };
        });
        globalStorage.set('scripts', [URL_A]);
        const manager = start();
        await settle();
        disablePlugin(URL_A);
        await settle();
        gate.resolve();
        await settle();
        expect(manager.isLoaded(URL_A)).toBe(false);
        expect(moduleOf(URL_A).destroy).toHaveBeenCalledTimes(1);
    });

    it('ends up on when switched back on while destroy is still running', async () => {
        const gate = deferred();
        moduleOf(URL_A).destroy.mockImplementation(() => gate.promise);
        globalStorage.set('scripts', [URL_A]);
        const manager = start();
        await settle();
        disablePlugin(URL_A);
        await settle();
        enablePlugin(URL_A);
        await settle();
        gate.resolve();
        await settle();
        expect(manager.getPlugin(URL_A)?.status).toBe('loaded');
        expect(moduleOf(URL_A).init).toHaveBeenCalledTimes(2);
        expect(moduleOf(URL_A).destroy).toHaveBeenCalledTimes(1);
    });

    it('does not load a removed local plugin when its off state is dropped', async () => {
        await storePluginScript(LOCAL, 'code');
        disablePlugin(LOCAL);
        start();
        await settle();
        await deletePluginScript(LOCAL);
        globalStorage.set('stored_scripts', []);
        enablePlugin(LOCAL);
        await settle();
        expect(download).not.toHaveBeenCalled();
    });
});
