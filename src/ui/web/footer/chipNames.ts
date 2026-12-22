/** What the built-in footer chips are called (the footer settings, the layout editor's preview). */
export const CHIP_NAMES: Record<string, string> = {
  "clock-display": "Zegar",
  "transport-timer": "Timer transportu",
  "lamp-timer": "Timer lampy",
  "spell-effects": "Czary na postaci",
  "pipe-status": "Fajka",
  "break-item-warning": "Ostrzeżenie o uszkodzeniu",
  "mail-status": "Status poczty",
  "package-status": "Status paczki",
  "weapon-state": "Stan broni",
  "attack-mode": "Tryb ataku",
  "release-guard-timer": "Timer zasłonięcia",
  "zask-timer": "Timer zaskoczenia",
  "order-timer": "Timer rozkazu",
  "combat-timer": "Timer walki (30s)",
  "world-destruction-timer": "Timer apokalipsy",
  "team-panel": "Panel drużyny",
  "connection-status": "Ping i zegar proxy",
};

/**
 * The built-in chips that leave the footer while they have nothing to show, so
 * the settings offer "zawsze" for them. The pipe, the lamp and the cover chip
 * are always there and have no such choice.
 */
export const IDLE_CHIPS: ReadonlySet<string> = new Set([
  "clock-display",
  "transport-timer",
  "spell-effects",
  "break-item-warning",
  "mail-status",
  "package-status",
  "weapon-state",
  "attack-mode",
  "zask-timer",
  "order-timer",
  "combat-timer",
  "world-destruction-timer",
  "team-panel",
  "connection-status",
]);
