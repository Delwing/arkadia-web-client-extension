import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import eventBus from "@modules/core/eventBus";
import { globalStorage } from "@modules/core/storage";
import { unregisterFooterItem } from "@modules/core/footerRegistry";
import type { FooterChipsBlock } from "@shared/footerLayoutTypes";
import ChipZone from "@web-ui/footer/ChipZone";
import { BUILTIN_FOOTER_ITEMS, registerBuiltinFooterItems } from "@web-ui/footer/builtinItems";
import { IDLE_CHIPS } from "@web-ui/footer/chipNames";
import { TOOLTIP_DELAY_MS } from "@shared/dom/tooltip";
import { merge, toConfig } from "@web/options/footerComponentRows";
import { defaultFooterComponents, validateFooterComponents, type FooterComponentConfig } from "@web/uiSettingsCore.ts";

const NOTHING_CLAIMED: ReadonlySet<string> = new Set();

/** The default config, every chip switched on, with `patch` applied to one of them. */
const withChip = (id: string, patch: Partial<FooterComponentConfig>) =>
  defaultFooterComponents.map((c) => ({ ...c, visible: true, ...(c.id === id ? patch : {}) }));

describe("the footer items' \"zawsze\"", () => {
  let container: HTMLElement;
  let root: Root;

  const configure = (footerComponents: FooterComponentConfig[]) =>
    act(() => globalStorage.set("uiSettings", { footerComponents } as never));
  const mount = (block: Partial<FooterChipsBlock> = {}) => act(() => root.render(
    <ChipZone block={{ type: "block", block: "chips", items: "rest", arrange: "wrap", ...block }} claimed={NOTHING_CLAIMED} />,
  ));
  const emit = (event: string, payload: unknown) => act(() => { eventBus.emit(event as never, payload as never); });
  const chip = (id: string) => container.querySelector<HTMLElement>(`#${id} .chip`);

  beforeEach(() => {
    localStorage.clear();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => registerBuiltinFooterItems());
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    BUILTIN_FOOTER_ITEMS.forEach((item) => unregisterFooterItem(item.id));
  });

  test("off, exactly the chips offered the option are missing while idle", () => {
    configure(withChip("", {}));
    mount();
    const empty = BUILTIN_FOOTER_ITEMS.map((item) => item.id).filter((id) => !chip(id));
    expect(empty.sort()).toEqual([...IDLE_CHIPS].sort());
  });

  test.each([...IDLE_CHIPS])("on, idle %s stays: dimmed, '-', no tone, not clickable", (id) => {
    configure(withChip(id, { alwaysVisible: true }));
    mount();
    const el = chip(id)!;
    expect(el.className).toBe("chip chip--idle");
    expect(el.tagName).toBe("DIV");
    expect(el.querySelector(".chip__val")?.textContent).toBe("-");
    expect(el.querySelector(".chip__lab")?.textContent).not.toBe("");
    expect(el.querySelector("svg")).not.toBeNull();
    // Only the one that was asked for.
    expect(container.querySelectorAll(".chip--idle")).toHaveLength(1);
  });

  test("hidden wins over it", () => {
    configure(withChip("combat-timer", { alwaysVisible: true, visible: false }));
    mount();
    expect(container.querySelector("#combat-timer")).toBeNull();
  });

  test("it follows the setting in every arrangement", () => {
    for (const block of [{ arrange: "fold" }, { arrange: "grid" }, { items: ["combat-timer"], quiet: true }] as Partial<FooterChipsBlock>[]) {
      configure(withChip("combat-timer", { alwaysVisible: true }));
      mount(block);
      expect(chip("combat-timer")).not.toBeNull();
      configure(withChip("combat-timer", {}));
      expect(chip("combat-timer")).toBeNull();
    }
  });

  test("an active chip is as it always was, and goes back to idle after", () => {
    configure(withChip("combat-timer", { alwaysVisible: true }));
    mount();
    emit("combatTimer", 25);
    expect(chip("combat-timer")!.className).toBe("chip chip--danger");
    expect(chip("combat-timer")!.querySelector(".chip__val")?.textContent).toBe("25");
    emit("combatTimer", null);
    expect(chip("combat-timer")!.className).toBe("chip chip--idle");
  });

  test("a chip going idle under the mouse takes its tooltip with it", () => {
    const tooltip = document.createElement("div");
    tooltip.id = "hover-tooltip";
    document.body.appendChild(tooltip);
    vi.useFakeTimers();
    try {
      configure(withChip("break-item-warning", { alwaysVisible: true }));
      mount();
      emit("breakItem", { text: "Miecz zaraz peknie" });
      act(() => {
        chip("break-item-warning")!.dispatchEvent(new MouseEvent("pointerover", { bubbles: true }));
        vi.advanceTimersByTime(TOOLTIP_DELAY_MS);
      });
      expect(tooltip.textContent).toContain("Miecz zaraz peknie");
      act(() => chip("break-item-warning")!.click());
      expect(chip("break-item-warning")!.className).toBe("chip chip--idle");
      expect(tooltip.textContent).toBe("");
    } finally {
      vi.useRealTimers();
      tooltip.remove();
    }
  });

  test("validating and the settings rows keep it, and leave it out where unset", () => {
    const saved = validateFooterComponents(withChip("combat-timer", { alwaysVisible: true }));
    expect(saved.filter((c) => c.alwaysVisible).map((c) => c.id)).toEqual(["combat-timer"]);
    expect(saved.find((c) => c.id === "zask-timer")).not.toHaveProperty("alwaysVisible");
    expect(toConfig(merge(saved, []), saved)).toEqual(saved);

    const junk = validateFooterComponents([{ id: "combat-timer", visible: true, order: 0, alwaysVisible: "tak" }]);
    expect(junk[0]).toEqual({ id: "combat-timer", visible: true, order: 0 });
  });
});
