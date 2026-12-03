import { useEffect, useState } from "react";
import eventBus from "@modules/core/eventBus";
import { openPlace } from "../places/placesData";
import { requestSettingsCategory } from "../settings/categories";
import { useAppServices } from "./appServices";
import { ErrorBoundary } from "./ErrorBoundary";
import { AppModalShell } from "../modals/AppModalShell";
import SettingsDialog from "../settings/SettingsDialog";
import { SAVE_SETTINGS_EVENT } from "../settings/categories";
import CharacterManagement from "../options/CharacterManagementModal";
import Keys from "../keys/Keys";
import Scripts from "../options/Scripts";
import AutomationWindow from "../automation/AutomationWindow";
import Recordings from "../options/Recordings";
import Places from "../places/Places";
import HelperSettings from "../options/HelperSettings";
import { isHelperSupported } from "../helperDownload";
import { openWindow } from "../modals/pageWindows";
import { LocationShareQr } from "../locationShare/LocationShareQr";
import { StorageReport } from "../storage/StorageReport";
import { FirstRunWizard, FIRST_RUN_MODAL_ID, type FirstRunConnection } from "../firstRun/FirstRunWizard";

/**
 * The page-level windows, opened by id through src/web/modals/appModal.ts. Each
 * keeps the ids its content and the tests look for (`#settings-root`,
 * `#binds-options`…). The log viewer's window is LogsWindow.
 */
export function AppModals({ connectionMode }: { connectionMode: FirstRunConnection }) {
    const { client, helperConnection } = useAppServices();
    // Klawisze portals its keymap toolbar into the header; the slot exists only once rendered.
    const [bindsHeaderSlot, setBindsHeaderSlot] = useState<HTMLDivElement | null>(null);
    // The wizard's step marks, likewise.
    const [firstRunHeaderSlot, setFirstRunHeaderSlot] = useState<HTMLDivElement | null>(null);

    useEffect(() => {
        // The map's "Dodaj skrót" and "Notatka" (and /notatka) open Miejsca on that room.
        const offs = [
            eventBus.on("shortcuts.addWithRoom", ({ roomId }) => openPlace(roomId, "shortcut")),
            eventBus.on("locationNote.edit", ({ roomId }) => openPlace(roomId, "note")),
            eventBus.on("locationNote.open", ({ roomId }) => openPlace(roomId, "note")),
        ];
        // Sync's "Rozwiąż" (src/modules/firebase/syncEngine.ts, which cannot import
        // the UI) asks for the sync page this way.
        const showSync = () => {
            requestSettingsCategory("data-sync");
            openWindow("settings");
        };
        window.addEventListener("show-export-import", showSync);
        return () => {
            offs.forEach((off) => off());
            window.removeEventListener("show-export-import", showSync);
        };
    }, []);

    return (
        <>
            <AppModalShell
                id="settings-modal"
                title="Ustawienia"
                modalClassName="app-modal--settings"
                dialogClassName="app-modal__dialog--xl app-modal__dialog--fill app-modal__dialog--phone-full"
                bodyClassName="app-modal__body--panel"
                headerActions={
                    <button
                        type="button"
                        className="popup-btn popup-btn--control popup-btn--sm"
                        id="settings-characters-btn"
                        onClick={() => openWindow("characters")}
                    >
                        Postacie
                    </button>
                }
                footer={
                    <>
                        {/* Shown while something is unsaved (SettingsDialog toggles it); closing keeps the edits for the next opening. */}
                        <button type="button" className="popup-btn popup-btn--control" id="settings-discard" title="Wróć do zapisanych ustawień" hidden>Odrzuć zmiany</button>
                        <button
                            type="button"
                            className="popup-btn popup-btn--control popup-btn--solid"
                            id="settings-save"
                            onClick={() => window.dispatchEvent(new Event(SAVE_SETTINGS_EVENT))}
                        >
                            Zapisz
                        </button>
                    </>
                }
            >
                <div id="settings-root" className="app-modal__panel">
                    <ErrorBoundary name="SettingsDialog">
                        <SettingsDialog soundManager={client.SoundManager} onEnableNotifications={() => client.enableNotifications()} />
                    </ErrorBoundary>
                </div>
            </AppModalShell>

            <AppModalShell id="character-management-modal" title="Zarządzanie postaciami">
                <div id="character-management-root">
                    <ErrorBoundary name="CharacterManagement"><CharacterManagement /></ErrorBoundary>
                </div>
            </AppModalShell>

            {/* Every change in Klawisze is stored at once, so there is no footer. */}
            <AppModalShell
                id="binds-modal"
                title="Klawisze"
                dialogClassName="app-modal__dialog--keys app-modal__dialog--phone-full"
                bodyClassName="app-modal__body--flush"
                headerSlot={{ id: "binds-header-slot", ref: setBindsHeaderSlot }}
            >
                <div id="binds-options">
                    <ErrorBoundary name="Keys">
                        <Keys helperConnection={isHelperSupported() ? helperConnection : null} headerSlot={bindsHeaderSlot} />
                    </ErrorBoundary>
                </div>
            </AppModalShell>

            {/* The panel scrolls its own list under a fixed tab bar and toolbar, so the body itself must not scroll. */}
            <AppModalShell
                id="scripts-modal"
                title="Wtyczki"
                dialogClassName="app-modal__dialog--xl app-modal__dialog--fill"
                bodyClassName="app-modal__body--panel"
            >
                <div id="scripts-options" className="app-modal__panel">
                    <ErrorBoundary name="Scripts"><Scripts /></ErrorBoundary>
                </div>
            </AppModalShell>

            <AppModalShell
                id="automation-modal"
                title="Skrypty"
                dialogClassName="app-modal__dialog--automation app-modal__dialog--phone-full"
                bodyClassName="app-modal__body--flush"
            >
                <div id="automation-options">
                    <ErrorBoundary name="AutomationWindow"><AutomationWindow /></ErrorBoundary>
                </div>
            </AppModalShell>

            <AppModalShell id="recordings-modal" title="Nagrania" dialogClassName="app-modal__dialog--lg">
                <div id="recordings-options">
                    <ErrorBoundary name="Recordings"><Recordings /></ErrorBoundary>
                </div>
            </AppModalShell>

            <AppModalShell
                id="places-modal"
                title="Miejsca"
                dialogClassName="app-modal__dialog--xl app-modal__dialog--phone-full"
                bodyClassName="app-modal__body--flush"
            >
                <div id="places-options">
                    <ErrorBoundary name="Places"><Places /></ErrorBoundary>
                </div>
            </AppModalShell>

            <AppModalShell id="helper-modal" title="Arkadia Helper" bodyClassName="app-modal__body--flush">
                <div id="helper-options">
                    <ErrorBoundary name="HelperSettings"><HelperSettings helperConnection={helperConnection} /></ErrorBoundary>
                </div>
            </AppModalShell>

            <AppModalShell id="location-share-modal" title="Kod QR lokacji" bodyClassName="app-modal__body--center">
                <LocationShareQr />
            </AppModalShell>

            <AppModalShell id="storage-modal" title="Pamięć przeglądarki" dialogClassName="app-modal__dialog--lg">
                <ErrorBoundary name="StorageReport"><StorageReport /></ErrorBoundary>
            </AppModalShell>

            {/* Pierwsze uruchomienie: opened at start on a browser with no client data, and from Ustawienia › Inne. */}
            <AppModalShell
                id={FIRST_RUN_MODAL_ID}
                title="Pierwsze uruchomienie"
                dialogClassName="app-modal__dialog--first-run"
                bodyClassName="app-modal__body--panel"
                headerSlot={{ id: "first-run-header-slot", ref: setFirstRunHeaderSlot }}
            >
                <ErrorBoundary name="FirstRunWizard">
                    <FirstRunWizard connection={connectionMode} headerSlot={firstRunHeaderSlot} />
                </ErrorBoundary>
            </AppModalShell>
        </>
    );
}
