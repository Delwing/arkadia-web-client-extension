import { mergeImportedDeposits } from "@client/scripts/deposits.ts";
import { mergeImportedKills } from "@client/scripts/killLifetimeStorage.ts";
import { characterStorage } from "@modules/core/storage";
import { addPendingImproveImports } from "@modules/data/pendingImproveImport.ts";
import { getSnapshot as getMultibinds, replaceAll as replaceMultibinds, toKey, type StoredMultibindRecord } from "@web/dataStores/multibindStore.ts";
import { collectCharacters } from "@web/options/export/characterKeys.ts";
import { localCharacter } from "@web/imports/localCharacter.ts";
import { parseDepositDb, parseImproveDb, parseKillDb, parseMultibindDb } from "@web/imports/mudletParsers.ts";
import { plural } from "@web/knowledge/knowledgeModel.ts";
import type { MudletDbKind } from "./mudletProfile";

/**
 * One Mudlet database into the client, with the choices the settings page
 * offers left at their defaults: the wizard runs on an empty profile, where
 * there is nothing for a choice to protect. The same databases, with every
 * choice, stay on Ustawienia › Import z innych klientów.
 */

export interface ImportOutcome {
    /** `waiting`: read, and kept until the character logs in (postępy). */
    kind: "done" | "waiting" | "empty";
    message: string;
}

const knownCharacters = () => {
    const current = characterStorage.getCharacter();
    return [...new Set([...(current ? [current] : []), ...collectCharacters()])];
};

const titleCase = (name: string) => name.charAt(0).toUpperCase() + name.slice(1);

export async function importMudletDb(kind: MudletDbKind, file: Blob): Promise<ImportOutcome> {
    switch (kind) {
        case "multibinds": return importMultibinds(file);
        case "zabici": return importKills(file);
        case "depozyty": return importDeposits(file);
        case "postepy": return importImprove(file);
    }
}

async function importMultibinds(file: Blob): Promise<ImportOutcome> {
    const parsed = await parseMultibindDb(file);
    if (parsed.rows.length === 0) return { kind: "empty", message: "Brak multibindów w pliku." };
    const merged = new Map<string, StoredMultibindRecord>();
    for (const item of await getMultibinds()) merged.set(toKey(item.roomId, item.index), item);
    // A later row of the same bind wins, as "Zachowaj ostatni wpis" on the settings page.
    const imported = new Set<string>();
    for (const row of parsed.rows) {
        const key = toKey(row.roomId, row.index);
        imported.add(key);
        merged.set(key, { roomId: row.roomId, index: row.index, action: row.action });
    }
    const list = [...merged.values()].sort((a, b) => (a.roomId - b.roomId) || (a.index - b.index));
    await replaceMultibinds(list);
    return { kind: "done", message: `${imported.size} ${plural(imported.size, "multibind", "multibindy", "multibindów")}` };
}

async function importKills(file: Blob): Promise<ImportOutcome> {
    const parsed = await parseKillDb(file);
    if (parsed.characters.length === 0) return { kind: "empty", message: "Brak zabitych w pliku." };
    const known = knownCharacters();
    let total = 0;
    const who: string[] = [];
    for (const mudlet of parsed.characters) {
        const entries = parsed.byCharacter[mudlet] ?? [];
        if (entries.length === 0) continue;
        const local = localCharacter(mudlet, known);
        await mergeImportedKills(local, entries, "max");
        total += entries.reduce((sum, e) => sum + e.count, 0);
        who.push(titleCase(local));
    }
    return { kind: "done", message: `${total} ${plural(total, "zabity", "zabitych", "zabitych")} (${who.join(", ")})` };
}

async function importDeposits(file: Blob): Promise<ImportOutcome> {
    const parsed = await parseDepositDb(file);
    if (parsed.characters.length === 0) return { kind: "empty", message: "Brak depozytów w pliku." };
    const known = knownCharacters();
    let written = 0;
    const who: string[] = [];
    for (const mudlet of parsed.characters) {
        const entries = parsed.byCharacter[mudlet] ?? [];
        if (entries.length === 0) continue;
        const local = localCharacter(mudlet, known);
        written += mergeImportedDeposits(local, entries, "missing");
        who.push(titleCase(local));
    }
    return { kind: "done", message: `${written} ${plural(written, "depozyt", "depozyty", "depozytów")} (${who.join(", ")})` };
}

async function importImprove(file: Blob): Promise<ImportOutcome> {
    const parsed = await parseImproveDb(file);
    const byCharacter = Object.fromEntries(
        parsed.characters
            .map((name) => [name, parsed.byCharacter[name] ?? []] as const)
            .filter(([, entries]) => entries.length > 0),
    );
    const names = Object.keys(byCharacter);
    if (names.length === 0) return { kind: "empty", message: "Brak postępów w pliku." };
    addPendingImproveImports(byCharacter);
    return {
        kind: "waiting",
        message: `trafią do licznika przy pierwszym logowaniu (${names.map(titleCase).join(", ")})`,
    };
}
