import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import eventBus from "@modules/core/eventBus";
import { globalStorage } from "@modules/core/storage";
import type { FooterLayout as Layout, FooterVitalsBlock } from "@shared/footerLayoutTypes";
import FooterLayout from "@web-ui/footer/layout/FooterLayout";
import { forgedFooterSkin } from "@web-ui/footer/layout/forgedSkin";

const STATE = {
  hp: 5, fatigue: 2, stuffed: 3, encumbrance: 0, soaked: 3, mana: 8, improve: 7, form: 3, intox: 0, headache: 0, panic: 0,
};

const layoutWith = (block: Partial<FooterVitalsBlock>): Layout => ({
  bands: [{ children: [{ type: "block", block: "vitals", ...block }] }],
});

describe("forgedFooterSkin vitals", () => {
  let container: HTMLElement;
  let root: Root;

  const settings = (value: Record<string, unknown>) => act(() => globalStorage.set("uiSettings", value as never));
  const mount = (block: Partial<FooterVitalsBlock> = {}) =>
    act(() => root.render(<FooterLayout layout={layoutWith(block)} skin={forgedFooterSkin} />));
  const keys = (selector: string) =>
    [...container.querySelectorAll<HTMLElement>(selector)].map((el) => el.dataset.vital);

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    settings({});
    act(() => { eventBus.emit("gmcp.char.state", STATE as never); });
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    settings({});
  });

  it("draws every vital as a gem, resting or not, when no mode was picked", () => {
    mount();
    expect(keys(".gem")).toEqual(Object.keys(STATE));
    expect(container.querySelector(".vital")).toBeNull();
    expect(container.querySelector(".gems")?.className).toBe("gems");
  });

  it.each([
    [0, ".vital__text", "6/7"],
    [1, ".vital__text", "[######-]"],
    [2, ".vital__text", "[#########-]"],
    [3, ".vital__bar", "6/7"],
  ])("draws the shared vitals in mode %i, by the rules of the other themes", (footerMode, meter, hp) => {
    settings({ footerMode, barOrder: ["mana", "fatigue", "hp", "intox"], alwaysVisibleBars: ["mana"] });
    mount();
    expect(container.querySelector(".gem")).toBeNull();
    // Intox rests and is not always shown; mana rests and is.
    expect(keys(".vital")).toEqual(["mana", "fatigue", "hp"]);
    expect(container.querySelector(`[data-vital="hp"] ${meter}`)?.textContent).toBe(hp);
  });

  it("follows a change of the mode and the order live", () => {
    mount();
    settings({ footerMode: 3 });
    expect(container.querySelector(".gem")).toBeNull();
    expect(container.querySelector(".vital__bar")).not.toBeNull();

    settings({ footerMode: 4, barOrder: ["panic", "hp"] });
    // The ones the order does not mention keep their gems, after it.
    expect(keys(".gem").slice(0, 3)).toEqual(["panic", "hp", "fatigue"]);
    expect(keys(".gem")).toHaveLength(11);
  });

  it("puts perRow vitals to a line in every mode", () => {
    mount({ perRow: 4 });
    expect(container.querySelector(".gems--per-row")).not.toBeNull();
    expect(container.querySelector<HTMLElement>(".footer-vitals")?.style.getPropertyValue("--gems-per-line")).toBe("4");

    settings({ footerMode: 0 });
    expect(container.querySelector<HTMLElement>(".status-vitals--grid")?.style.getPropertyValue("--vitals-per-row")).toBe("4");
  });

  it("shows Postępy once, as the bar when asked for, in every mode", () => {
    for (const footerMode of [0, 1, 2, 3, 4]) {
      settings({ footerMode });
      mount({ improveBar: true });
      expect(container.querySelectorAll(".improve-bar")).toHaveLength(1);
      expect(container.querySelectorAll(".improve-seg.on")).toHaveLength(7);
      expect(container.querySelector('[data-vital="improve"]')).toBeNull();

      mount();
      expect(container.querySelector(".improve-bar")).toBeNull();
      expect(container.querySelectorAll('[data-vital="improve"]')).toHaveLength(1);
    }
  });
});
