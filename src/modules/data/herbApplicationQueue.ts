import { getBindableUses, type HerbsData } from './dataStores/herbsStore';
import { herbEffectTokens } from './herbEffects';

export const HERB_APPLICATION_KINDS = ['zme', 'kon', 'man'] as const;
export type HerbApplicationKind = typeof HERB_APPLICATION_KINDS[number];
export const HERB_APPLICATION_LABELS: Record<HerbApplicationKind, string> = {
    zme: 'Zmęczenie', kon: 'Kondycja', man: 'Mana',
};
const TOKENS: Record<HerbApplicationKind, string[]> = {
    zme: ['-zmc'], kon: ['+kon'], man: ['+man', '+mana'],
};
export interface HerbApplicationEntry {
    herbId: string;
    action: string;
    count: number;
}
export interface HerbApplicationQueue {
    kind: HerbApplicationKind;
    entries: HerbApplicationEntry[];
    next: string | null;
}
export interface HerbApplicationState {
    busy: boolean;
    queues: HerbApplicationQueue[];
}

/** One bindable action per stocked herb, always A–Z. */
export function applicationEntries(kind: HerbApplicationKind, data: HerbsData | null, totals: Record<string, number>): HerbApplicationEntry[] {
    return Object.keys(totals).sort((a, b) => a.localeCompare(b)).flatMap(herbId => {
        if (totals[herbId] < 1 || (kind === 'zme' && herbId === 'deliona')) return [];
        const use = getBindableUses(data?.herb_id_to_use[herbId]).find(use => {
            const tokens = herbEffectTokens(use.effect);
            return !tokens.includes('tr') && TOKENS[kind].some(token => tokens.includes(token));
        });
        return use ? [{ herbId, action: use.action, count: totals[herbId] }] : [];
    });
}

/** A name cursor survives depletion and bag recounts without shifting indices. */
export function nextApplication(entries: HerbApplicationEntry[], after?: string): HerbApplicationEntry | undefined {
    return (after ? entries.find(entry => entry.herbId.localeCompare(after) > 0) : undefined) ?? entries[0];
}
