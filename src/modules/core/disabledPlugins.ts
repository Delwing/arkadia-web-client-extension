import type { PluginInfo } from '@shared/types/Plugin';
import { parseRegistryBundleUrl } from '@shared/marketplace/registryClient.ts';
import { globalStorage } from './storage';

/**
 * Plugins the player switched off without removing them.
 *
 * They stay in the `scripts` / `stored_scripts` lists; this is a separate map of
 * what is off, so an existing install (no map at all) has everything on.
 */
export const DISABLED_SCRIPTS_KEY = 'disabled_scripts';

/** What the plugin called itself when it last ran: an off plugin cannot be asked. */
export type DisabledPluginInfo = Partial<Pick<PluginInfo, 'name' | 'version' | 'author' | 'description'>>;
export type DisabledPlugins = Record<string, DisabledPluginInfo>;

/**
 * What the off state is kept under. A catalogue plugin goes by its slug, not its
 * URL: the URL carries the version, and an update must not switch it back on.
 */
export function disabledPluginKey(id: string): string {
    const registry = parseRegistryBundleUrl(id);
    return registry ? `registry:${registry.slug}` : id;
}

export function getDisabledPlugins(): DisabledPlugins {
    const saved: unknown = globalStorage.get(DISABLED_SCRIPTS_KEY);
    return saved && typeof saved === 'object' && !Array.isArray(saved) ? (saved as DisabledPlugins) : {};
}

export function isPluginDisabled(id: string, disabled: DisabledPlugins = getDisabledPlugins()): boolean {
    return Object.prototype.hasOwnProperty.call(disabled, disabledPluginKey(id));
}

export function disablePlugin(id: string, info?: DisabledPluginInfo): void {
    globalStorage.set(DISABLED_SCRIPTS_KEY, {
        ...getDisabledPlugins(),
        [disabledPluginKey(id)]: {
            name: info?.name,
            version: info?.version,
            author: info?.author,
            description: info?.description,
        },
    });
}

/** Switch a plugin back on, or forget its off state when it is removed. */
export function enablePlugin(id: string): void {
    const disabled = getDisabledPlugins();
    if (!isPluginDisabled(id, disabled)) return;
    const next = { ...disabled };
    delete next[disabledPluginKey(id)];
    globalStorage.set(DISABLED_SCRIPTS_KEY, next);
}
