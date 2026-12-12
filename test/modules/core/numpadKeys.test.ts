import { beforeEach, describe, expect, it } from "vitest";
import { globalStorage } from "@modules/core/storage";
import { bindMatches, type BindSettings } from "@modules/core/keymapTypes";
import {
    bindCodeOf,
    isNumLockOffNumpad,
    isNumpadNotNavigation,
    isShiftedNumpad,
    numLockOffNavKey,
    restoreNumpadShift,
} from "@modules/core/numpadKeys";

const key = (code: string, key: string, mods: Partial<KeyboardEvent> = {}) =>
    new KeyboardEvent("keydown", { code, key, ...mods });

const num8On = () => key("Numpad8", "8");
const num8Off = () => key("Numpad8", "ArrowUp");

function setBinds(binds: Partial<BindSettings>): void {
    globalStorage.set("binds", binds as BindSettings);
}

describe("numpadKeys", () => {
    beforeEach(() => setBinds({}));

    it("reads NumLock off from the key the numpad reports", () => {
        expect(isNumLockOffNumpad(num8Off())).toBe(true);
        expect(isNumLockOffNumpad(num8On())).toBe(false);
        expect(isNumLockOffNumpad(key("NumpadDecimal", ","))).toBe(false);
        expect(isNumLockOffNumpad(key("NumpadDecimal", "Delete"))).toBe(true);
        // A real arrow, and numpad keys NumLock leaves alone.
        expect(isNumLockOffNumpad(key("ArrowUp", "ArrowUp"))).toBe(false);
        expect(isNumLockOffNumpad(key("NumpadEnter", "Enter"))).toBe(false);
    });

    it("keeps the numpad the numpad by default", () => {
        expect(bindCodeOf(num8Off())).toBe("Numpad8");
        expect(bindMatches(num8Off(), { key: "Numpad8" })).toBe(true);
        // The command line must not take it for history.
        expect(isNumpadNotNavigation(num8Off())).toBe(true);
        expect(isNumpadNotNavigation(num8On())).toBe(false);
        expect(isNumpadNotNavigation(key("ArrowUp", "ArrowUp"))).toBe(false);
    });

    it("tells NumLock off apart when the keymap asks", () => {
        setBinds({ numLockAware: true });
        expect(bindCodeOf(num8Off())).toBe("Numpad8Off");
        expect(bindCodeOf(num8On())).toBe("Numpad8");
        expect(bindMatches(num8Off(), { key: "Numpad8" })).toBe(false);
        expect(bindMatches(num8On(), { key: "Numpad8" })).toBe(true);
        expect(bindMatches(num8Off(), { key: "Numpad8Off" })).toBe(true);
        // Nothing on it: it acts as the arrow it reports.
        expect(isNumpadNotNavigation(num8Off())).toBe(false);
    });

    it("keeps a bound NumLock-off key away from the command line", () => {
        setBinds({ numLockAware: true, custom: [{ key: "Numpad8Off", command: "kiwnij" }] });
        expect(isNumpadNotNavigation(num8Off())).toBe(true);
        expect(isNumpadNotNavigation(key("Numpad2", "ArrowDown"))).toBe(false);
    });

    describe("Shift on the numpad with NumLock on (Windows)", () => {
        // Windows lets go of Shift and sends the navigation key; NumLock still reads on.
        const shiftedNum5 = () => {
            const ev = key("Numpad5", "Clear");
            ev.getModifierState = (k: string) => k === "NumLock";
            return ev;
        };

        it("tells it from a NumLock-off press", () => {
            expect(isShiftedNumpad(shiftedNum5())).toBe(true);
            expect(isShiftedNumpad(key("Numpad5", "Clear"))).toBe(false);
            expect(isShiftedNumpad(key("Numpad5", "5"))).toBe(false);
            expect(isNumLockOffNumpad(shiftedNum5())).toBe(false);
        });

        it("puts Shift back so a Shift+Num5 bind matches", () => {
            const ev = shiftedNum5();
            restoreNumpadShift(ev);
            expect(ev.shiftKey).toBe(true);
            expect(bindMatches(ev, { key: "Numpad5", shift: true })).toBe(true);
            expect(bindMatches(ev, { key: "Numpad5" })).toBe(false);
        });

        it("leaves a real NumLock-off press alone", () => {
            const ev = key("Numpad5", "Clear");
            restoreNumpadShift(ev);
            expect(ev.shiftKey).toBe(false);
        });

        it("stays on the NumLock-on key when NumLock is told apart", () => {
            setBinds({ numLockAware: true });
            const ev = shiftedNum5();
            restoreNumpadShift(ev);
            expect(bindCodeOf(ev)).toBe("Numpad5");
            expect(bindMatches(ev, { key: "Numpad5Off", shift: true })).toBe(false);
        });

        it("is not history browsing on the command line", () => {
            const ev = key("Numpad8", "ArrowUp");
            ev.getModifierState = (k: string) => k === "NumLock";
            expect(isNumpadNotNavigation(ev)).toBe(true);
            setBinds({ numLockAware: true });
            expect(isNumpadNotNavigation(ev)).toBe(true);
        });
    });

    it("names the navigation key behind a NumLock-off code", () => {
        expect(numLockOffNavKey("Numpad8Off")).toBe("ArrowUp");
        expect(numLockOffNavKey("Numpad5Off")).toBe("Clear");
        expect(numLockOffNavKey("Numpad8")).toBeNull();
        expect(numLockOffNavKey("KeyQOff")).toBeNull();
    });
});
