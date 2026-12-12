/**
 * The numpad with NumLock off.
 *
 * With NumLock off the numpad digits report navigation keys (`key` is
 * `ArrowUp`, `Home`, `Clear`...) while `code` stays `Numpad8`. Binds match on
 * `code`, so they fire either way, but anything reading `key` (the command
 * line's history on ArrowUp/ArrowDown) mistakes Num8 for a real arrow.
 *
 * By default the numpad is the numpad whatever NumLock says. A keymap can opt
 * into telling the two apart (`BindSettings.numLockAware`): then a NumLock-off
 * numpad key is its own key, `Numpad8Off`, free to bind, and with nothing on it
 * it does what the navigation key does.
 *
 * Windows hides Shift on a numpad key while NumLock is on (isShiftedNumpad);
 * the page puts it back (restoreNumpadShift) before any bind reads the key.
 */

import { globalStorage } from "./storage";

/** Numpad keys NumLock changes, with what each reports when it is off. */
const NUMLOCK_OFF_KEYS: Record<string, string> = {
    Numpad0: "Insert",
    Numpad1: "End",
    Numpad2: "ArrowDown",
    Numpad3: "PageDown",
    Numpad4: "ArrowLeft",
    Numpad5: "Clear",
    Numpad6: "ArrowRight",
    Numpad7: "Home",
    Numpad8: "ArrowUp",
    Numpad9: "PageUp",
    NumpadDecimal: "Delete",
};

/** Suffix of the bind code for a numpad key pressed with NumLock off. */
export const NUMLOCK_OFF_SUFFIX = "Off";

/** As much of a keystroke as the numpad checks read. A DOM `KeyboardEvent` satisfies it. */
export type NumpadKeyEvent = Pick<KeyboardEvent, "code" | "key"> & {
    getModifierState?(key: string): boolean;
};

/** A numpad key reporting its navigation key (`Clear`, `ArrowUp`...) instead of a digit. */
function reportsNavigation(ev: NumpadKeyEvent): boolean {
    return ev.code in NUMLOCK_OFF_KEYS && ev.key.length > 1;
}

/**
 * Shift on a numpad key with NumLock on, as Windows delivers it. Windows makes
 * Shift+Num8 type the arrow: it releases Shift, sends the key as with NumLock
 * off and presses Shift again, so the page gets `key: "ArrowUp"` with
 * `shiftKey` false. NumLock itself still reads on, which is what tells it from
 * a real NumLock-off press. A Mac has no NumLock to read on, and its numpad
 * always types digits, so this never fires there.
 */
export function isShiftedNumpad(ev: NumpadKeyEvent): boolean {
    return reportsNavigation(ev) && ev.getModifierState?.("NumLock") === true;
}

/**
 * Puts back the Shift Windows hid on a numpad key (see isShiftedNumpad), on the
 * event itself, so every bind reading `shiftKey` sees Shift+Num5 as pressed.
 */
export function restoreNumpadShift(ev: NumpadKeyEvent & { readonly shiftKey: boolean }): void {
    if (!ev.shiftKey && isShiftedNumpad(ev)) {
        Object.defineProperty(ev, "shiftKey", { value: true, configurable: true });
    }
}

/**
 * Whether this keystroke is a numpad key NumLock turned into a navigation key.
 * Read from `key` rather than getModifierState: a Mac has no NumLock and its
 * numpad always types digits, which this reads as on. A Shift+numpad press
 * with NumLock on reports a navigation key too, but is not one.
 */
export function isNumLockOffNumpad(ev: NumpadKeyEvent): boolean {
    return reportsNavigation(ev) && !isShiftedNumpad(ev);
}

/** `Numpad8Off` → `Numpad8`, or null for any other code. */
export function numLockOffBase(code: string): string | null {
    if (!code.endsWith(NUMLOCK_OFF_SUFFIX)) return null;
    const base = code.slice(0, -NUMLOCK_OFF_SUFFIX.length);
    return base in NUMLOCK_OFF_KEYS ? base : null;
}

/** `Numpad8` → `Numpad8Off`, or null for a key NumLock leaves alone. */
export function numLockOffCode(code: string): string | null {
    return code in NUMLOCK_OFF_KEYS ? code + NUMLOCK_OFF_SUFFIX : null;
}

/** The navigation key a NumLock-off numpad code stands for: `Numpad8Off` → `ArrowUp`. */
export function numLockOffNavKey(code: string): string | null {
    const base = numLockOffBase(code);
    return base ? NUMLOCK_OFF_KEYS[base] : null;
}

interface NumLockState {
    aware: boolean;
    /** NumLock-off codes something in the keymap sits on. */
    bound: Set<string>;
}

let state: NumLockState | null = null;

/** Every `key` in the binds, however deep: slots, lists and maps alike. */
function collectKeys(value: unknown, out: Set<string>): void {
    if (Array.isArray(value)) {
        for (const item of value) collectKeys(item, out);
    } else if (value && typeof value === "object") {
        for (const [field, item] of Object.entries(value)) {
            if (field === "key" && typeof item === "string") out.add(item);
            else collectKeys(item, out);
        }
    }
}

function stateOf(binds: unknown): NumLockState {
    const keys = new Set<string>();
    collectKeys(binds, keys);
    return {
        aware: !!(binds as { numLockAware?: unknown } | undefined)?.numLockAware,
        bound: new Set([...keys].filter(key => numLockOffBase(key) !== null)),
    };
}

function currentState(): NumLockState {
    if (!state) {
        state = stateOf(globalStorage.get("binds"));
        globalStorage.onChange("binds", binds => { state = stateOf(binds); });
    }
    return state;
}

/** Whether the active keymap tells NumLock-off numpad keys apart. */
export function isNumLockAware(): boolean {
    return currentState().aware;
}

/** The code a bind matches this keystroke on: `code`, or `Numpad8Off` when NumLock is told apart. */
export function bindCodeOf(ev: NumpadKeyEvent, numLockAware = isNumLockAware()): string {
    return numLockAware && isNumLockOffNumpad(ev) ? ev.code + NUMLOCK_OFF_SUFFIX : ev.code;
}

/**
 * Whether a command line should leave this keystroke alone instead of reading
 * its `key` as an arrow or a page key: a NumLock-off numpad key, unless NumLock
 * is told apart and nothing is bound on that key. The command line hears the
 * key before the binds do, so it has to know a bind will take it.
 */
export function isNumpadNotNavigation(ev: NumpadKeyEvent): boolean {
    // Shift+Num8 with NumLock on is a numpad key with Shift, not an arrow.
    if (isShiftedNumpad(ev)) return true;
    if (!isNumLockOffNumpad(ev)) return false;
    const { aware, bound } = currentState();
    return !aware || bound.has(ev.code + NUMLOCK_OFF_SUFFIX);
}
