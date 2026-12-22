import Client from "../Client";
import {PluginManager} from "../PluginManager";
import {getAllStoredPluginIds} from "../utils/pluginStorage";
import {globalStorage} from "@modules/core/storage";
import {DISABLED_SCRIPTS_KEY, getDisabledPlugins, isPluginDisabled} from "@modules/core/disabledPlugins";
import { getHostPort } from "../ports";

const STORAGE_KEY = "scripts";
const STORED_SCRIPTS_KEY = "stored_scripts";

export default function initExternalScripts(client: Client) {
    // Create PluginManager instance
    const pluginManager = new PluginManager(client);

    let known: string[] = [];
    let knownStored: string[] = [];

    // Plugins whose destroy() is still running.
    const unloading = new Set<string>();

    // Both URL-based and stored plugins, without the ones switched off
    const wantedPlugins = () => {
        const disabled = getDisabledPlugins();
        return [...known, ...knownStored].filter(id => !isPluginDisabled(id, disabled));
    };

    const unload = async (id: string) => {
        unloading.add(id);
        try {
            await pluginManager.unloadPlugin(id);
        } finally {
            unloading.delete(id);
        }
    };

    const apply = async () => {
        // Get currently loaded plugins
        const currentlyLoaded = pluginManager.getLoadedPlugins().map(p => p.url);

        // Unload plugins that are no longer in the list or were switched off
        const wanted = wantedPlugins();
        const toUnload = currentlyLoaded.filter(id => !wanted.includes(id) && !unloading.has(id));
        await Promise.all(toUnload.map(unload));

        // Load new plugins (both URLs and stored). The list is read again: a plugin
        // may have been switched on or off while the unloading was under way.
        const toLoad = wantedPlugins().filter(id => !pluginManager.isLoaded(id));
        await Promise.all(toLoad.map(id => pluginManager.loadPlugin(id)));
    };

    // Load stored plugins from IndexedDB on initialization
    const loadStoredPluginsFromDB = async () => {
        try {
            knownStored = await getAllStoredPluginIds();
        } catch (error) {
            console.error("Failed to load stored plugins from IndexedDB:", error);
        }
        await apply();
    };

    const host = getHostPort();
    const param = host.getLaunchParam("add-script");
    let handled = false;

    const checkParam = () => {
        if (handled || !param) return;
        handled = true;
        if (!known.includes(param)) {
            known.push(param);
            globalStorage.set(STORAGE_KEY, known);
            apply();
        }
        host.clearLaunchParam("add-script");
    };

    // Load initial scripts from storage
    const initialScripts = globalStorage.get(STORAGE_KEY);
    if (initialScripts) {
        known = Array.isArray(initialScripts) ? initialScripts : [];
        apply();
    }

    globalStorage.onChange(STORAGE_KEY, (newValue) => {
        known = Array.isArray(newValue) ? newValue : [];
        apply();
    });

    // Removing a stored plugin also drops its off state, so the stored ids are read
    // again first: with the old ones the deleted plugin would be loaded once more.
    globalStorage.onChange(DISABLED_SCRIPTS_KEY, () => {
        loadStoredPluginsFromDB();
    });

    globalStorage.onChange(STORED_SCRIPTS_KEY, () => {
        loadStoredPluginsFromDB();
    });

    checkParam();

    // Load stored plugins from IndexedDB on initialization
    loadStoredPluginsFromDB();

    // Listen for storage events from other windows (like the editor)
    host.onStorageChange('stored_scripts_updated', () => {
        loadStoredPluginsFromDB();
    });

    // Return plugin manager for access by other modules
    return pluginManager;
}
