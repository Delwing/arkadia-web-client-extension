/**
 * Whether to offer the first-run wizard: this browser had no client data when
 * the page started (a new profile, or one whose site data was cleared).
 *
 * Read when this module is evaluated, before main.ts's own code runs (the
 * layout manager's first-boot default writes `uiSettings` there). Other modules
 * may run before it: the build evaluates shared chunks first, and MudClient
 * stores its connection mode as it loads. So only keys nothing writes during
 * start-up tell a used profile from a new one.
 */

/** Set once the wizard has been opened. */
const DONE_KEY = "firstRunDone";

/**
 * A profile that has played has a character; one that only changed settings
 * has saved them. Neither is written before the player does something.
 */
const PROFILE_KEYS = ["currentCharacter", "uiSettings"];

function readFreshProfile(): boolean {
    try {
        if (localStorage.getItem(DONE_KEY) !== null) return false;
        return PROFILE_KEYS.every((key) => localStorage.getItem(key) === null);
    } catch {
        // Storage refused (privacy mode): nothing would be kept anyway.
        return false;
    }
}

const freshProfile = readFreshProfile();

/** `?firstRun` in the address opens the wizard on any profile, to try it out. */
function forcedByUrl(): boolean {
    try {
        return new URLSearchParams(location.search).has("firstRun");
    } catch {
        return false;
    }
}

export function shouldOfferFirstRun(): boolean {
    if (forcedByUrl()) return true;
    if (!freshProfile) return false;
    try {
        return localStorage.getItem(DONE_KEY) === null;
    } catch {
        return false;
    }
}

export function markFirstRunDone(): void {
    try {
        localStorage.setItem(DONE_KEY, "1");
    } catch {
        // Nothing to do: the wizard just comes back next time.
    }
}
