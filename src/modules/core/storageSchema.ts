/**
 * Typed storage schemas for character-scoped and global storage keys.
 *
 * Each interface maps localStorage key names to their value types.
 * Keys with unknown/complex shapes use `any` with TODO comments.
 */

import type { Settings } from './defaultSettings';
import type { BindSettings, KeymapStore } from './keymapTypes';
import type { CustomSound } from './customSounds';
import type { UiSettings, ShellSettings, RenderSettings, MapSettings, BehaviorSettings } from '@shared/uiSettingsTypes';
import type { LayoutState } from '@web/layout/types';
import type { WidgetInstance } from './widgetLayout';
import type { DesktopButtonsSettings } from '@web/desktopButtonSettings';
import type { Settings as MobileButtonsSettings } from '@web/mobileButtonSettings';
import type { DeviceInfo } from '@modules/device/deviceTypes';
import type { UserTrigger } from '@client/scripts/userTriggers';
import type { UserAlias } from '@client/scripts/userAliases';
import type { AutomationGroup } from './automation';
import type { UserScript } from '@client/scripts/userScripts';
import type { UserTimer } from '@client/scripts/userTimers';
import type { ShortcutEntry } from '@client/scripts/shortcuts';
import type { ContractsSnapshot } from '@client/scripts/contracts';
import type { AttackMode } from '@client/utils/attackController';
import type { CharGender } from '@shared/events/gmcpTypes';
import type { CechyHistoryEntry } from '@client/scripts/cechyHistory';
import type { CarriageRecord } from '@client/scripts/carriage';
import type { StoredInventory } from '@client/scripts/inventory';
import type { WornArmor } from '@client/scripts/armor';
import type { CustomLetterTemplate } from '@shared/types/letter.ts';

/**
 * Character-scoped storage keys.
 * These are prefixed with `<characterName>:` in localStorage.
 */
export interface CharacterStorageSchema {
    settings: Settings;
    kill_counter: Record<string, number>;
    kill_counter_session: Record<string, { mySession: number; teamSession: number }>;
    kill_counter_team: Record<string, Record<string, number>>;
    improve_counter: any;
    improve_counter_lifetime: any;
    cechy_history: CechyHistoryEntry[];
    deposits: any; // TODO: type when deposits structure is defined
    containers: any; // TODO: type when containers structure is defined
    /** Last known inventory, for the inventory window */
    inventory: StoredInventory;
    /** Armour worn, slot by slot, for the armour window */
    worn_armor: WornArmor;
    herb_counts: any; // HerbBagsState
    herbs_data: any; // TODO: type when herbs data structure is defined
    mapperRoomId: number;
    lastLang: string;
    object_num: string;
    clock_active_domain: string;
    language_max_levels: Record<string, number>;
    profession: string;
    introduced_remembered: string[];
    introduced_presented: string[];
    peopleLocalEvents: any; // TODO: type when people local events structure is defined
    lua_gags_delete_lines: any; // TODO: type lua gags delete lines config
    lua_gags_colors: any; // TODO: type lua gags colors config
    lua_gags_walka_config: any; // TODO: type lua gags walka config
    attack_mode: AttackMode;
    chat_history: any[]; // TODO: use serialized ChatEntry[] type
    gender: CharGender;
    pipe_filled: boolean;
    carriages: Record<string, CarriageRecord>;
    /** Ostatnie znane haslo do drzwi Lisicy, np. "1-9-5-2". */
    lisica_code: string;
    /** Data plugins keep through `api.storage.character`, by plugin id then key. */
    plugin_data: Record<string, Record<string, unknown>>;
}

/**
 * Global (non-character-scoped) storage keys.
 * These are stored directly in localStorage without a character prefix.
 */
export interface GlobalStorageSchema {
    uiSettings: UiSettings;
    // Concern-scoped slices split out of uiSettings (shared/synced). See
    // @modules/core/settings and @shared/uiSettingsTypes.
    shellSettings: ShellSettings;
    renderSettings: RenderSettings;
    mapSettings: MapSettings;
    behaviorSettings: BehaviorSettings;
    binds: BindSettings;
    shortcuts: Record<string, ShortcutEntry>;
    triggers: UserTrigger[];
    aliases: UserAlias[];
    /** Groups that aliases and triggers can belong to. See @modules/core/automation. */
    automationGroups: AutomationGroup[];
    /** Scripts run by aliases, triggers and their own command. See @client/scripts/userScripts. */
    automationScripts: UserScript[];
    automationTimers: UserTimer[];
    mobileButtonSettings: MobileButtonsSettings;
    desktopButtonSettings: DesktopButtonsSettings;
    scripts: string[];
    stored_scripts: string[];
    /** Installed plugins that are switched off. See @modules/core/disabledPlugins. */
    disabled_scripts: Record<string, { name?: string; version?: string; author?: string; description?: string }>;
    loggingEnabled: boolean;
    logFileSaveEnabled: boolean;
    keymaps: KeymapStore;
    active_keymap_id: string;
    currentCharacter: string;
    layoutManagerState: LayoutState;
    /** Widgets placed over the game output. See @modules/core/widgetLayout. */
    widgetLayout: WidgetInstance[];
    deviceInfo: DeviceInfo;
    objectsListPosition: any; // TODO: type position data
    mobileButtonsPosition: any; // TODO: type position data
    /** Joystick centres as viewport fractions, per id and orientation. Device-local. */
    mobileJoystickPositions: Record<string, Partial<Record<'portrait' | 'landscape', { x: number; y: number }>>>;
    settingsMigrationsVersion: number;
    contracts: ContractsSnapshot;
    custom_sounds: CustomSound[];
    /** Letter templates made by the user. See @modules/core/letterTemplates. */
    letter_templates: CustomLetterTemplate[];
    last_world_rebirth: number;
    /** Rooms a carriage cannot enter, gathered by the player. Shared across characters. */
    carriage_blocked_rooms: number[];
    /** Parravon fog advice: shortest on average, or shortest in the unluckiest case. */
    parravon_fog_mode: 'average' | 'safe';
    /**
     * Push account credential minted by the push Worker. See @modules/push.
     *
     * Shaped inline rather than imported so this schema stays free of a cycle
     * back through the storage module. Global, not per character: a phone
     * receives alerts for whichever character is being played.
     */
    pushCredentials: { pushId: string; pushSecret: string };
    /** Anonymous contributor credential minted by the crowd Worker. See @modules/crowd. */
    crowdCredentials: { contributorId: string; secret: string };
    /** Credentials this browser held before sync brought another device's; handed to the Worker to merge. */
    crowdCredentialsRetired: { contributorId: string; secret: string }[];
    /**
     * Data plugins keep through `api.storage.global`, by plugin id then key.
     * Named apart from the character key `plugin_data`: the first-character
     * migration moves unscoped character keys under the character prefix.
     */
    plugin_global_data: Record<string, Record<string, unknown>>;
    /**
     * Postępy read from a Mudlet profile before the character ever logged in
     * here (the first-run wizard), by lower-case character name. Merged into
     * that character's counter at its first login. See @modules/data/pendingImproveImport.
     */
    pending_improve_import: Record<string, { date: string; count: number }[]>;
}

/**
 * Options that control per-key behavior for character storage.
 */
export interface CharacterStorageKeyOptions {
    /** If true, fire change events even when the new value is null */
    notifyOnNull?: boolean;
    /** Default value to return when no stored value exists */
    defaultValue?: unknown;
}

/**
 * Per-key options for character-scoped keys that need special behavior.
 */
export const CHARACTER_KEY_OPTIONS: Partial<Record<keyof CharacterStorageSchema, CharacterStorageKeyOptions>> = {
    settings: { notifyOnNull: true, defaultValue: undefined }, // defaultSettings applied at read time
    peopleLocalEvents: { notifyOnNull: true },
    attack_mode: { notifyOnNull: true },
    chat_history: { notifyOnNull: true },
    containers: { notifyOnNull: true },
    deposits: { notifyOnNull: true },
    inventory: { notifyOnNull: true },
    worn_armor: { notifyOnNull: true },
    herb_counts: { notifyOnNull: true },
    improve_counter: { notifyOnNull: true },
    improve_counter_lifetime: { notifyOnNull: true },
    cechy_history: { notifyOnNull: true },
    introduced_remembered: { notifyOnNull: true },
    kill_counter: { notifyOnNull: true },
    kill_counter_session: { notifyOnNull: true },
    kill_counter_team: { notifyOnNull: true },
    lastLang: { notifyOnNull: true },
    lua_gags_delete_lines: { notifyOnNull: true },
    lua_gags_colors: { notifyOnNull: true },
    lua_gags_walka_config: { notifyOnNull: true },
    profession: { notifyOnNull: true },
    plugin_data: { notifyOnNull: true },
};

/** All character-scoped storage keys as a const array for runtime use. */
export const characterStorageKeys = [
    'settings',
    'kill_counter',
    'kill_counter_session',
    'kill_counter_team',
    'improve_counter',
    'improve_counter_lifetime',
    'cechy_history',
    'deposits',
    'containers',
    'inventory',
    'worn_armor',
    'herb_counts',
    'herbs_data',
    'mapperRoomId',
    'lastLang',
    'object_num',
    'clock_active_domain',
    'language_max_levels',
    'profession',
    'introduced_remembered',
    'introduced_presented',
    'peopleLocalEvents',
    'lua_gags_delete_lines',
    'lua_gags_colors',
    'lua_gags_walka_config',
    'attack_mode',
    'chat_history',
    'gender',
    'pipe_filled',
    'carriages',
    'lisica_code',
    'plugin_data',
] as const satisfies readonly (keyof CharacterStorageSchema)[];

/** All global storage keys as a const array for runtime use. */
export const globalStorageKeys = [
    'uiSettings',
    'shellSettings',
    'renderSettings',
    'mapSettings',
    'behaviorSettings',
    'binds',
    'shortcuts',
    'triggers',
    'aliases',
    'automationGroups',
    'automationScripts',
    'automationTimers',
    'mobileButtonSettings',
    'desktopButtonSettings',
    'scripts',
    'stored_scripts',
    'disabled_scripts',
    'loggingEnabled',
    'logFileSaveEnabled',
    'keymaps',
    'active_keymap_id',
    'currentCharacter',
    'layoutManagerState',
    'widgetLayout',
    'deviceInfo',
    'objectsListPosition',
    'mobileButtonsPosition',
    'mobileJoystickPositions',
    'settingsMigrationsVersion',
    'custom_sounds',
    'letter_templates',
    'last_world_rebirth',
    'carriage_blocked_rooms',
    'parravon_fog_mode',
    'pushCredentials',
    'crowdCredentials',
    'crowdCredentialsRetired',
    'plugin_global_data',
    'pending_improve_import',
] as const satisfies readonly (keyof GlobalStorageSchema)[];
