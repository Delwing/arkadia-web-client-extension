import { AppModal, prepareModal } from "./appModal";

/**
 * The page-level windows (app/AppModals.tsx, app/LogsWindow.tsx), by name. What
 * opens or closes one calls these instead of firing a window event at whoever
 * might be listening.
 */
export type PageWindow =
    | "settings"
    | "characters"
    | "binds"
    | "scripts"
    | "automation"
    | "recordings"
    | "places"
    | "helper"
    | "locationShare"
    | "logs"
    | "storage"
    | "firstRun";

const IDS: Record<PageWindow, string> = {
    settings: "settings-modal",
    characters: "character-management-modal",
    binds: "binds-modal",
    scripts: "scripts-modal",
    automation: "automation-modal",
    recordings: "recordings-modal",
    places: "places-modal",
    helper: "helper-modal",
    locationShare: "location-share-modal",
    logs: "logs-modal",
    storage: "storage-modal",
    firstRun: "first-run-modal",
};

/** The windows a jump elsewhere (a room on the map, a recording to play) closes. */
const OPTION_WINDOWS: PageWindow[] = ["settings", "binds", "scripts", "automation", "recordings", "places"];

export function openWindow(window: PageWindow): void {
    AppModal.byId(IDS[window])?.show();
}

/**
 * Mount a window's content without opening it, for a request that has to reach
 * the content before the window opens (which page Ustawienia shows).
 */
export function prepareWindow(window: PageWindow): void {
    const element = document.getElementById(IDS[window]);
    if (element) prepareModal(element);
}

export function closeWindow(window: PageWindow): void {
    (document.activeElement as HTMLElement | null)?.blur?.();
    AppModal.byId(IDS[window])?.hide();
}

/** Close the option windows, for an action that takes the player back to the game. */
export function closeOptionWindows(): void {
    (document.activeElement as HTMLElement | null)?.blur?.();
    for (const window of OPTION_WINDOWS) AppModal.byId(IDS[window])?.hide();
}
