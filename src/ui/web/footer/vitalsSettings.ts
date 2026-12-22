import { useEffect, useState } from "react";
import { globalStorage } from "@modules/core/storage";

/**
 * `uiSettings.footerMode` (Stopka → Tryb stopki):
 * 0 Liczbowy "6/7" · 1 Pasek "[######-]" one mark per point · 2 Pasek jednolity,
 * the same on a fixed 10 · 3 Pasek graficzny, a thin meter with the numbers ·
 * 4 Kafelki, one pip per point, stone gems under the Kuźnia theme (the default).
 */
export type VitalsMode = 0 | 1 | 2 | 3 | 4;

export interface VitalsSettings {
  /** Kolejność pasków; empty for the default one. */
  order: string[];
  /** The vitals shown at rest too ("zawsze"). */
  always: string[];
  mode: VitalsMode;
}

function readSettings(): VitalsSettings {
  const settings = globalStorage.get("uiSettings") as {
    barOrder?: string[];
    alwaysVisibleBars?: string[];
    footerMode?: number;
  } | null;
  const mode = settings?.footerMode;
  return {
    order: Array.isArray(settings?.barOrder) ? settings.barOrder : [],
    always: Array.isArray(settings?.alwaysVisibleBars) ? settings.alwaysVisibleBars : [],
    mode: typeof mode === "number" && mode >= 0 && mode <= 4 ? (mode as VitalsMode) : 4,
  };
}

/** How the player wants the vitals drawn, following the settings live. */
export function useVitalsSettings(): VitalsSettings {
  const [settings, setSettings] = useState(readSettings);
  useEffect(() => globalStorage.onChange("uiSettings", () => setSettings(readSettings())), []);
  return settings;
}
