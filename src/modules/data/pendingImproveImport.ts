import { globalStorage } from "@modules/core/storage";

/**
 * Postępy waiting for their character.
 *
 * The Mudlet postępy database holds days per character, but the counter can
 * only take them for the character that is logged in. The first-run wizard
 * runs before any login, so it parks them here by character name, and the
 * counter (@client/scripts/improveCounter) merges a character's days the first
 * time that character logs in.
 */

export interface PendingImproveEntry {
    date: string;
    count: number;
}

const KEY = "pending_improve_import";

const nameKey = (name: string) => name.trim().toLowerCase();

/** Every character with days waiting, by lower-case name. */
export function getPendingImproveImports(): Record<string, PendingImproveEntry[]> {
    return globalStorage.get(KEY) ?? {};
}

/** Park the days of each character (by its Mudlet name), replacing any already waiting for it. */
export function addPendingImproveImports(byCharacter: Record<string, PendingImproveEntry[]>): void {
    const pending = { ...getPendingImproveImports() };
    for (const [name, entries] of Object.entries(byCharacter)) {
        if (entries.length > 0) pending[nameKey(name)] = entries;
    }
    write(pending);
}

/** Take the days waiting for this character, removing them from the store. */
export function takePendingImproveImport(character: string): PendingImproveEntry[] | null {
    const pending = getPendingImproveImports();
    const key = nameKey(character);
    const entries = pending[key];
    if (!entries) return null;
    const rest = { ...pending };
    delete rest[key];
    write(rest);
    return entries;
}

/** Drop what waits for one character, or for all of them. */
export function discardPendingImproveImports(character?: string): void {
    if (character === undefined) {
        globalStorage.remove(KEY);
        return;
    }
    const rest = { ...getPendingImproveImports() };
    delete rest[nameKey(character)];
    write(rest);
}

function write(pending: Record<string, PendingImproveEntry[]>): void {
    if (Object.keys(pending).length === 0) globalStorage.remove(KEY);
    else globalStorage.set(KEY, pending);
}
