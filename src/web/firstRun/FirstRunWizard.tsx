import { useEffect, useMemo, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import eventBus from "@modules/core/eventBus";
import { isMobileOs } from "@shared/dom/mobileOs.ts";
import { BookOpen, CloudDownload, FolderInput, Keyboard, MessageCircleQuestion, Puzzle, Sparkles, type LucideIcon } from "lucide-react";
import { Button, Segmented, Select } from "@web-ui/primitives/index.ts";
import mudletIcon from "@web/imports/icons/mudlet.png";
import blowtorchIcon from "@web/imports/icons/blowtorch.png";
// Inlined, not <img>: the dragon is drawn in currentColor so it follows the theme.
import arkadiaIcon from "@web/imports/icons/arkadia.svg?raw";
import AliasImport from "@web/imports/AliasImport.tsx";
import { closeWindow, openWindow } from "@web/modals/pageWindows.ts";
import { MODAL_EVENT } from "@web/modals/appModal.ts";
import { openSettingsPage } from "@web/settings/categories.ts";
import { apply as applyUiSettings, load as loadUiSettings, save as saveUiSettings, type ColorTheme } from "@web/uiSettingsCore.ts";
import { isHelperSupported } from "@web/helperDownload.ts";
import type { ProxyMode } from "@web/MudClient.ts";
import { desktopOs, findMudletProfiles, MUDLET_DBS, PASTE_HINT, PROFILES_PATH, type MudletDbKind, type MudletProfile } from "./mudletProfile";
import { importMudletDb, type ImportOutcome } from "./mudletProfileImport";
import "./firstRun.css";

/** DOM id of the wizard's window (AppModals). */
export const FIRST_RUN_MODAL_ID = "first-run-modal";

export interface FirstRunConnection {
    get: () => ProxyMode;
    set: (mode: ProxyMode) => void;
}

type Origin = "new" | "import" | "restore";
type Step = "start" | "import" | "restore" | "look" | "done";

const THEMES: { id: ColorTheme; label: string; ground: string; text: string; accent: string }[] = [
    { id: "default", label: "Domyślny", ground: "#161a24", text: "#f1f5f9", accent: "#6da7da" },
    { id: "forged", label: "Forge", ground: "#12100d", text: "#cdbfa3", accent: "#b8965a" },
    { id: "dark-neutral", label: "Neutralny", ground: "#242424", text: "#e0e0e0", accent: "#82a0c8" },
    { id: "gray", label: "Gray", ground: "#141416", text: "#d8d8dc", accent: "#a0a5af" },
    { id: "icy", label: "Icy", ground: "#101820", text: "#e0e8f0", accent: "#58b0e8" },
    { id: "forest", label: "Forest", ground: "#121a14", text: "#d8e8d0", accent: "#5cb85c" },
    { id: "fantasy", label: "Fantasy", ground: "#1a1225", text: "#e8dff5", accent: "#b88aed" },
    { id: "light-parchment", label: "Pergamin", ground: "#f5f0e6", text: "#3a3228", accent: "#8b5a2b" },
    { id: "light-silver", label: "Srebrny", ground: "#f0f2f5", text: "#1a1c20", accent: "#3366bb" },
];

const MODES: { value: ProxyMode; label: string; description: string }[] = [
    { value: "direct", label: "Bezpośrednio", description: "Prosto z karty, bez instalowania. Zrywa się, gdy karta zaśnie." },
    { value: "helper", label: "Pomocnik", description: "Przez aplikację Arkadia Helper na tym komputerze." },
    { value: "proxy", label: "Proxy", description: "Postać zostaje w grze, gdy karta zaśnie. Najlepsze na telefon." },
];

// A constant object: React 19 re-parses an inline {__html} on every render.
const ARKADIA_ICON_HTML = { __html: arkadiaIcon };

const ORIGINS: { value: Origin; title: string; text: string; Icon: LucideIcon | null }[] = [
    { value: "new", title: "Dopiero zaczynam", text: "Nowa przygoda", Icon: Sparkles },
    // The clients' own logos say it better than any icon.
    { value: "import", title: "Gram w innym kliencie", text: "Mudlet, Arkadia, Blowtorch", Icon: null },
    { value: "restore", title: "Mam już dane", text: "Synchronizacja, kopia", Icon: CloudDownload },
];

const STEP_NUMBER: Record<Step, number> = { start: 1, import: 1, restore: 1, look: 2, done: 3 };

interface DbRow {
    kind: MudletDbKind;
    title: string;
    file: string;
    found: boolean;
    selected: boolean;
    outcome?: ImportOutcome | { kind: "error"; message: string };
}

/**
 * Pierwsze uruchomienie: the window a browser with no client data opens on.
 * Where the player comes from (new, another client, data elsewhere), then the
 * look and the connection, then where to learn more. Every step can be skipped;
 * Ustawienia › Inne opens it again.
 */
export function FirstRunWizard({ connection, headerSlot }: { connection: FirstRunConnection; headerSlot: HTMLElement | null }) {
    // Opened again from settings, it starts over.
    const [run, setRun] = useState(0);
    useEffect(() => {
        const element = document.getElementById(FIRST_RUN_MODAL_ID);
        const restart = () => setRun((n) => n + 1);
        element?.addEventListener(MODAL_EVENT.show, restart);
        return () => element?.removeEventListener(MODAL_EVENT.show, restart);
    }, []);
    return <Wizard key={run} connection={connection} headerSlot={headerSlot} />;
}

function Wizard({ connection, headerSlot }: { connection: FirstRunConnection; headerSlot: HTMLElement | null }) {
    const [step, setStep] = useState<Step>("start");
    const [origin, setOrigin] = useState<Origin>("new");
    const [imported, setImported] = useState<string[]>([]);
    const [theme, setTheme] = useState<ColorTheme>(() => loadUiSettings().colorTheme);
    const [mode, setMode] = useState<ProxyMode>(connection.get);
    const [phonePicked, setPhonePicked] = useState(false);

    const close = () => closeWindow("firstRun");

    const goLook = () => {
        // On a phone the tab sleeps in the pocket: proxy keeps the character in the game.
        if (isMobileOs() && connection.get() === "direct") {
            connection.set("proxy");
            setMode("proxy");
            setPhonePicked(true);
        }
        setStep("look");
    };

    const pickTheme = (id: ColorTheme) => {
        setTheme(id);
        const next = { ...loadUiSettings(), colorTheme: id };
        saveUiSettings(next);
        applyUiSettings(next);
    };

    const pickMode = (next: ProxyMode) => {
        setMode(next);
        setPhonePicked(false);
        connection.set(next);
    };

    let body: ReactNode;
    let footer: ReactNode;
    switch (step) {
        case "start":
            body = (
                <>
                    <div className="first-run__hero">
                        <img src="logo.png" className="first-run__logo" alt="Dargoth Client" />
                        <h3 className="first-run__title">Witaj!</h3>
                        <p className="first-run__lead">Trzy szybkie kroki i grasz. Każdy możesz pominąć.</p>
                    </div>
                    <div className="first-run__origins" id="first-run-origin">
                        {ORIGINS.map(({ value, title, text, Icon }) => (
                            <button
                                key={value}
                                type="button"
                                className="first-run__origin"
                                data-origin={value}
                                onClick={() => {
                                    setOrigin(value);
                                    if (value === "new") goLook();
                                    else setStep(value);
                                }}
                            >
                                {Icon ? <Icon className="first-run__origin-icon" size={26} strokeWidth={1.6} /> : (
                                    <span className="first-run__origin-logos">
                                        <img src={mudletIcon} alt="" />
                                        <span dangerouslySetInnerHTML={ARKADIA_ICON_HTML} />
                                        <img src={blowtorchIcon} alt="" />
                                    </span>
                                )}
                                <span className="first-run__origin-title">{title}</span>
                                <span className="first-run__origin-text">{text}</span>
                            </button>
                        ))}
                    </div>
                </>
            );
            footer = <Button variant="ghost" className="app-modal__footer-start" onClick={close}>Pomiń kreator</Button>;
            break;
        case "import":
            body = <ImportStep onImported={(titles) => setImported((was) => [...new Set([...was, ...titles])])} />;
            footer = (
                <>
                    <Button variant="ghost" className="app-modal__footer-start" onClick={() => setStep("start")}>Wstecz</Button>
                    <Button variant="solid" id="first-run-next" onClick={goLook}>Dalej</Button>
                </>
            );
            break;
        case "restore":
            body = <RestoreStep />;
            footer = (
                <>
                    <Button variant="ghost" className="app-modal__footer-start" onClick={() => setStep("start")}>Wstecz</Button>
                    <Button variant="ghost" id="first-run-next" onClick={goLook}>Zacznij od zera</Button>
                </>
            );
            break;
        case "look":
            body = (
                <LookStep
                    theme={theme}
                    onTheme={pickTheme}
                    mode={mode}
                    onMode={pickMode}
                    phonePicked={phonePicked}
                />
            );
            footer = (
                <>
                    <Button variant="ghost" className="app-modal__footer-start" onClick={() => setStep(origin === "new" ? "start" : origin)}>Wstecz</Button>
                    <Button variant="solid" id="first-run-next" onClick={() => setStep("done")}>Dalej</Button>
                </>
            );
            break;
        case "done":
            body = <DoneStep theme={theme} mode={mode} imported={imported} close={close} />;
            footer = (
                <>
                    <Button variant="ghost" className="app-modal__footer-start" onClick={() => setStep("look")}>Wstecz</Button>
                    <Button variant="solid" id="first-run-finish" onClick={close}>Graj</Button>
                </>
            );
            break;
    }

    const current = STEP_NUMBER[step];
    return (
        <div className="first-run" data-step={step}>
            {headerSlot && createPortal(
                <div className="first-run__steps">
                    {[1, 2, 3].map((n) => <span key={n} className={n <= current ? "first-run__step is-done" : "first-run__step"} />)}
                    <span className="first-run__steps-label">{current} z 3</span>
                </div>,
                headerSlot,
            )}
            <div className="first-run__content">{body}</div>
            <div className="app-modal__footer">{footer}</div>
        </div>
    );
}

function Title({ children }: { children: ReactNode }) {
    return <h3 className="first-run__title">{children}</h3>;
}

/** A client's logo and name over what is imported from it. */
function Source({ icon, children }: { icon: ReactNode; children: ReactNode }) {
    return <div className="first-run__source">{icon}{children}</div>;
}

// ── 1a: another client ──────────────────────────────────────────────────────

function ImportStep({ onImported }: { onImported: (titles: string[]) => void }) {
    const os = useMemo(() => desktopOs(navigator.platform, navigator.userAgent), []);
    const input = useRef<HTMLInputElement>(null);
    const [profiles, setProfiles] = useState<MudletProfile<File>[] | null>(null);
    const [profilePath, setProfilePath] = useState("");
    const [rows, setRows] = useState<DbRow[]>([]);
    const [busy, setBusy] = useState(false);
    const [copied, setCopied] = useState(false);

    // A folder picker: React has no prop for it.
    useEffect(() => {
        input.current?.setAttribute("webkitdirectory", "");
    }, []);

    const showProfile = (profile: MudletProfile<File> | undefined) => {
        setProfilePath(profile?.path ?? "");
        setRows(MUDLET_DBS.map((db) => ({
            kind: db.kind,
            title: db.title,
            file: db.file,
            found: !!profile?.files[db.kind],
            selected: !!profile?.files[db.kind],
        })));
    };

    const onPick = (event: ChangeEvent<HTMLInputElement>) => {
        const files = [...(event.target.files ?? [])];
        event.target.value = "";
        if (files.length === 0) return;
        const found = findMudletProfiles(files);
        setProfiles(found);
        showProfile(found[0]);
    };

    const copy = () => {
        void navigator.clipboard?.writeText(PROFILES_PATH[os]).then(() => setCopied(true), () => undefined);
    };

    const profile = profiles?.find((p) => p.path === profilePath);
    const chosen = rows.filter((r) => r.found && r.selected && !r.outcome);

    const runImport = async () => {
        if (!profile) return;
        setBusy(true);
        const titles: string[] = [];
        for (const row of chosen) {
            const file = profile.files[row.kind];
            if (!file) continue;
            let outcome: DbRow["outcome"];
            try {
                outcome = await importMudletDb(row.kind, file);
                if (outcome.kind !== "empty") titles.push(row.title);
            } catch (err) {
                outcome = { kind: "error", message: err instanceof Error ? err.message : "Nie udało się odczytać pliku." };
            }
            setRows((was) => was.map((r) => r.kind === row.kind ? { ...r, outcome } : r));
        }
        setBusy(false);
        if (titles.length) onImported(titles);
    };

    return (
        <>
            <Title>Import z innego klienta</Title>
            <Source icon={<img src={mudletIcon} alt="" />}>Mudlet</Source>
            <input ref={input} type="file" multiple hidden onChange={onPick} id="first-run-folder-input" />
            {profiles === null ? (
                <div className="first-run__box">
                    <div className="first-run__path">
                        <code>{PROFILES_PATH[os]}</code>
                        <Button size="sm" onClick={copy}>{copied ? "Skopiowano" : "Kopiuj"}</Button>
                    </div>
                    <p className="first-run__howto">
                        Wybierz folder, {PASTE_HINT[os]}, i wskaż folder swojego profilu.
                    </p>
                    <Button variant="solid" id="first-run-pick-folder" className="first-run__pick" onClick={() => input.current?.click()}>
                        <FolderInput size={16} /> Wybierz folder profilu…
                    </Button>
                </div>
            ) : (
                <div className="first-run__box first-run__box--list" id="first-run-mudlet-files">
                    <div className="first-run__folder">
                        {profiles.length > 1 ? (
                            <Select className="first-run__profile" value={profilePath} onChange={(e) => showProfile(profiles.find((p) => p.path === e.target.value))}>
                                {profiles.map((p) => <option key={p.path} value={p.path}>{p.name || "(wybrany folder)"}</option>)}
                            </Select>
                        ) : (
                            <b>{profile?.name || "Wybrany folder"}</b>
                        )}
                        <span className="first-run__muted">
                            {profile
                                ? `znaleziono ${Object.keys(profile.files).length} z ${MUDLET_DBS.length} plików`
                                : "nie ma tu plików Mudleta"}
                        </span>
                        <Button size="sm" variant="ghost" className="first-run__change" onClick={() => input.current?.click()} disabled={busy}>Zmień folder</Button>
                    </div>
                    {rows.map((row) => (
                        <label key={row.kind} className={row.found ? "first-run__db" : "first-run__db is-missing"} data-kind={row.kind}>
                            <input
                                type="checkbox"
                                checked={row.selected && row.found}
                                disabled={!row.found || busy || !!row.outcome}
                                onChange={() => setRows((was) => was.map((r) => r.kind === row.kind ? { ...r, selected: !r.selected } : r))}
                            />
                            <span className="first-run__db-text">
                                <span className="first-run__db-title">{row.title}</span>
                                {row.outcome && <span className={`first-run__db-result is-${row.outcome.kind}`}>{row.outcome.message}</span>}
                            </span>
                            <span className={`first-run__badge ${badgeClass(row)}`}>{badgeLabel(row)}</span>
                        </label>
                    ))}
                    <div className="first-run__db-actions">
                        <Button size="sm" variant="solid" id="first-run-import" disabled={busy || chosen.length === 0} onClick={() => void runImport()}>
                            {busy ? <><span className="popup-spinner" /> Importowanie…</> : `Importuj zaznaczone (${chosen.length})`}
                        </Button>
                    </div>
                </div>
            )}
            <Source icon={<span dangerouslySetInnerHTML={ARKADIA_ICON_HTML} />}>Klient Arkadii</Source>
            <AliasImport source="arkadia" />
            <Source icon={<img src={blowtorchIcon} alt="" />}>Blowtorch</Source>
            <AliasImport source="blowtorch" />
            <a className="first-run__link" href="#" onClick={(e) => { e.preventDefault(); openSettingsPage("data-import"); }}>Więcej importów w ustawieniach</a>
        </>
    );
}

function badgeClass(row: DbRow): string {
    if (row.outcome?.kind === "error") return "is-error";
    if (row.outcome?.kind === "done") return "is-done";
    if (row.outcome?.kind === "empty") return "is-muted";
    if (!row.found) return "is-muted";
    if (row.kind === "postepy" || row.outcome?.kind === "waiting") return "is-later";
    return "is-found";
}

function badgeLabel(row: DbRow): string {
    if (row.outcome?.kind === "error") return "błąd";
    if (row.outcome?.kind === "done") return "zaimportowano";
    if (row.outcome?.kind === "waiting") return "po zalogowaniu";
    if (row.outcome?.kind === "empty") return "pusty";
    if (!row.found) return "brak";
    return row.kind === "postepy" ? "po zalogowaniu" : "znaleziono";
}

// ── 1b: data kept elsewhere ─────────────────────────────────────────────────

function RestoreStep() {
    const cards: { id: string; title: string; text: string; Icon: LucideIcon; primary?: boolean }[] = [
        { id: "sync", title: "Synchronizacja", text: "Zaloguj się na swoje konto", Icon: CloudDownload, primary: true },
        { id: "backup", title: "Dysk Google lub plik", text: "Wczytaj kopię zapasową", Icon: FolderInput },
    ];
    return (
        <>
            <Title>Przywróć dane</Title>
            <div className="first-run__restore">
                {cards.map(({ id, title, text, Icon, primary }) => (
                    <button
                        key={id}
                        type="button"
                        className={primary ? "first-run__card is-primary" : "first-run__card"}
                        id={`first-run-restore-${id}`}
                        onClick={() => openSettingsPage(id === "sync" ? "data-sync" : "data-backup")}
                    >
                        <Icon className="first-run__card-icon" size={22} strokeWidth={1.6} />
                        <span className="first-run__card-title">{title}</span>
                        <span className="first-run__card-text">{text}</span>
                    </button>
                ))}
            </div>
        </>
    );
}

// ── 2: look and connection ──────────────────────────────────────────────────

function LookStep({ theme, onTheme, mode, onMode, phonePicked }: {
    theme: ColorTheme;
    onTheme: (theme: ColorTheme) => void;
    mode: ProxyMode;
    onMode: (mode: ProxyMode) => void;
    phonePicked: boolean;
}) {
    const modes = MODES.filter((m) => m.value !== "helper" || isHelperSupported() || mode === "helper");
    return (
        <>
            <Title>Wygląd i połączenie</Title>
            <div className="first-run__themes" id="first-run-themes">
                {THEMES.map((t) => (
                    <button
                        key={t.id}
                        type="button"
                        className={t.id === theme ? "first-run__theme is-active" : "first-run__theme"}
                        data-theme={t.id}
                        onClick={() => onTheme(t.id)}
                    >
                        <span className="first-run__swatch" style={{ background: t.ground }}>
                            <span style={{ background: t.text }} />
                            <span style={{ background: t.text, opacity: 0.45, width: "40%" }} />
                            <i style={{ background: t.accent }} />
                        </span>
                        {t.label}
                    </button>
                ))}
            </div>
            <div className="first-run__mode">
                <div id="first-run-mode">
                    <Segmented<ProxyMode> value={mode} onChange={onMode} options={modes.map(({ value, label }) => ({ value, label }))} />
                </div>
                {phonePicked && <span className="first-run__pill" id="first-run-phone-proxy">telefon</span>}
            </div>
            <p className="first-run__mode-text">{MODES.find((m) => m.value === mode)?.description}</p>
        </>
    );
}

// ── 3: done ─────────────────────────────────────────────────────────────────

function DoneStep({ theme, mode, imported, close }: { theme: ColorTheme; mode: ProxyMode; imported: string[]; close: () => void }) {
    const themeDef = THEMES.find((t) => t.id === theme);
    const then = (action: () => void) => () => { close(); action(); };
    const links: { id: string; title: string; text: string; Icon: LucideIcon; onClick: () => void }[] = [
        { id: "docs", title: "Dokumentacja", text: "Co potrafi klient", Icon: BookOpen, onClick: then(() => eventBus.emit("docs.popup.open")) },
        { id: "assistant", title: "Asystent", text: "Pytaj o klienta", Icon: MessageCircleQuestion, onClick: then(() => eventBus.emit("assistant.popup.open")) },
        { id: "plugins", title: "Wtyczki", text: "Dodatki od graczy", Icon: Puzzle, onClick: then(() => openWindow("scripts")) },
        { id: "keys", title: "Klawisze", text: "Skróty i bindy", Icon: Keyboard, onClick: then(() => openWindow("binds")) },
    ];
    return (
        <>
            <div className="first-run__hero first-run__hero--done">
                <img src="logo.png" className="first-run__logo first-run__logo--small" alt="" />
                <h3 className="first-run__title">Gotowe!</h3>
            </div>
            <div className="first-run__summary" id="first-run-summary">
                <span className="first-run__chip">
                    <i style={{ background: themeDef?.accent }} />Motyw: {themeDef?.label ?? theme}
                </span>
                <span className="first-run__chip">Połączenie: {MODES.find((m) => m.value === mode)?.label}</span>
                {imported.length > 0 && <span className="first-run__chip is-done">Zaimportowano: {imported.join(", ")}</span>}
            </div>
            <div className="first-run__links">
                {links.map(({ id, title, text, Icon, onClick }) => (
                    <button key={id} type="button" className="first-run__tile" data-link={id} onClick={onClick}>
                        <Icon size={20} strokeWidth={1.6} />
                        <span className="first-run__tile-title">{title}</span>
                        <span className="first-run__tile-text">{text}</span>
                    </button>
                ))}
            </div>
            <p className="first-run__footnote">Kreator znajdziesz w Ustawieniach › Inne.</p>
        </>
    );
}
