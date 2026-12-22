import type { ReactNode } from "react";
import { CONFIG_ORDER_BASE, registerFooterItem, type FooterItem } from "@modules/core/footerRegistry";
import { defaultFooterComponents } from "@web/defaultUiSettings";
import {
  FajkaChip,
  LampChip,
  SpellEffectsChip,
  CombatChip,
  ZaskChip,
  AttackChip,
  TeamChip,
  TransportChip,
  PackageChip,
  MailChip,
  ApocalypseChip,
  BreakItemChip,
  ClockChip,
  WeaponChip,
  CoverChip,
  OrderChip,
  ConnectionChip,
} from "./chips";

/**
 * The complete set of built-in footer chips, as registry items. Their ids match
 * the `uiSettings.footerComponents` config ids, so the registry can apply the
 * user's show/hide + ordering to them.
 *
 * A host opts into these by calling `registerBuiltinFooterItems()` once
 * (prepareStockFooter does). The registry then filters/orders them by config and merges
 * them with any plugin items — so the host just renders `getFooterItems()`.
 */
const CHIPS: Record<string, (alwaysVisible?: boolean) => ReactNode> = {
  "clock-display": (always) => <ClockChip always={always} />,
  "pipe-status": () => <FajkaChip />,
  "lamp-timer": () => <LampChip />,
  "spell-effects": (always) => <SpellEffectsChip always={always} />,
  "weapon-state": (always) => <WeaponChip always={always} />,
  "combat-timer": (always) => <CombatChip always={always} />,
  "zask-timer": (always) => <ZaskChip always={always} />,
  "release-guard-timer": () => <CoverChip />,
  "attack-mode": (always) => <AttackChip always={always} />,
  "order-timer": (always) => <OrderChip always={always} />,
  "team-panel": (always) => <TeamChip always={always} />,
  "transport-timer": (always) => <TransportChip always={always} />,
  "package-status": (always) => <PackageChip always={always} />,
  "mail-status": (always) => <MailChip always={always} />,
  "world-destruction-timer": (always) => <ApocalypseChip always={always} />,
  "break-item-warning": (always) => <BreakItemChip always={always} />,
  "connection-status": (always) => <ConnectionChip always={always} />,
};

// Until a player saves their own footer config, the chips sit (and hide) exactly as
// the default config says, so saving the settings once changes nothing on screen.
export const BUILTIN_FOOTER_ITEMS: FooterItem[] = defaultFooterComponents
  .filter((config) => config.id in CHIPS)
  .map((config) => ({
    id: config.id,
    order: CONFIG_ORDER_BASE + config.order,
    hiddenByDefault: !config.visible,
    source: "builtin" as const,
    render: CHIPS[config.id],
  }));

/** Register the built-in chips into the common registry (call once per UI that wants them). */
export function registerBuiltinFooterItems(): void {
  for (const item of BUILTIN_FOOTER_ITEMS) registerFooterItem(item);
}
