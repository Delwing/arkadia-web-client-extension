import { useEffect, useState } from "react";
import { mergeLifetimeData, type MergeMode } from "@client/scripts/improveCounter.ts";
import { characterStorage, globalStorage } from "@modules/core/storage";
import { discardPendingImproveImports, getPendingImproveImports } from "@modules/data/pendingImproveImport.ts";
import type { ImproveDbResult } from "@modules/data/improveDbImport.shared";
import { Button, Field, Notice, Select } from "@web-ui/primitives/index.ts";
import { parseImproveDb } from "./mudletParsers";
import { ImportActions, ImportRow, type ImportResult } from "./ImportRow";

export default function PostepyImport() {
    const [busy, setBusy] = useState(false);
    const [preview, setPreview] = useState<{ parsed: ImproveDbResult; selected: string; mode: MergeMode } | null>(null);
    const [result, setResult] = useState<ImportResult>(null);
    const current = characterStorage.getCharacter();
    // Days the first-run wizard parked for characters that have not logged in yet.
    const [waiting, setWaiting] = useState(() => Object.keys(getPendingImproveImports()));
    useEffect(() => globalStorage.onChange("pending_improve_import", (value) => setWaiting(Object.keys(value ?? {}))), []);

    const onFile = async (file: File) => {
        setBusy(true);
        setResult(null);
        setPreview(null);
        try {
            const parsed = await parseImproveDb(file);
            if (parsed.characters.length === 0) {
                setResult({ kind: "error", message: "Baza nie zawiera żadnych danych." });
            } else {
                const lower = current?.toLowerCase() ?? "";
                const selected = parsed.characters.find(c => c.toLowerCase() === lower) ?? parsed.characters[0];
                setPreview({ parsed, selected, mode: "max" });
            }
        } catch (err) {
            setResult({ kind: "error", message: err instanceof Error ? err.message : "Nieznany błąd." });
        } finally {
            setBusy(false);
        }
    };

    const onImport = () => {
        if (!preview) return;
        const entries = preview.parsed.byCharacter[preview.selected];
        if (!entries?.length) {
            setResult({ kind: "error", message: "Brak danych dla wybranej postaci." });
            return;
        }
        if (mergeLifetimeData(entries, preview.mode)) {
            const total = entries.reduce((s, e) => s + e.count, 0);
            setResult({ kind: "done", message: `Zaimportowano ${entries.length} dni (${total} postępów).` });
            setPreview(null);
        } else {
            setResult({ kind: "error", message: "Licznik nie jest jeszcze zainicjalizowany — zaloguj się postacią i spróbuj ponownie." });
        }
    };

    const entries = preview ? preview.parsed.byCharacter[preview.selected] ?? [] : [];

    return (
        <ImportRow
            id="import-postepy"
            title="Postępy"
            file={<>Plik <code>Database_improvee.db</code> z profilu Mudleta. Trafia do licznika bieżącej postaci{current ? ` (${current})` : ""}.</>}
            accept=".db"
            busy={busy}
            onFile={onFile}
            result={result}
            onDismiss={() => setResult(null)}
        >
            {waiting.length > 0 && !preview && (
                <Notice className="import-row__waiting">
                    Czekają postępy z Mudleta dla: <b>{waiting.join(", ")}</b>. Trafią do licznika przy pierwszym logowaniu tej postaci.{" "}
                    <Button size="sm" variant="ghost" id="import-postepy-discard" onClick={() => discardPendingImproveImports()}>Odrzuć</Button>
                </Notice>
            )}
            {preview && (
                <>
                    <div className="settings-fields-row">
                        {preview.parsed.characters.length > 1 && (
                            <Field label="Postać z Mudleta">
                                <Select
                                    className="settings-narrow"
                                    value={preview.selected}
                                    onChange={(e) => setPreview({ ...preview, selected: e.target.value })}
                                >
                                    {preview.parsed.characters.map(c => <option key={c} value={c}>{c}</option>)}
                                </Select>
                            </Field>
                        )}
                        <Field label="Tryb">
                            <Select
                                className="settings-narrow"
                                value={preview.mode}
                                onChange={(e) => setPreview({ ...preview, mode: e.target.value as MergeMode })}
                            >
                                <option value="max">Weź maksimum</option>
                                <option value="add">Dodaj wszystko</option>
                            </Select>
                        </Field>
                    </div>
                    <p className="popup-field__hint">
                        {entries.length} dni, {entries.reduce((s, e) => s + e.count, 0)} postępów.{" "}
                        {preview.mode === "max"
                            ? "Dla każdego dnia zostanie wzięty wyższy wynik."
                            : "Postępy z Mudleta zostaną dodane do istniejących."}
                    </p>
                    <ImportActions onImport={onImport} onCancel={() => setPreview(null)} />
                </>
            )}
        </ImportRow>
    );
}
