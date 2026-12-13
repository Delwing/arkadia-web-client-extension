export type SoundCategory =
    | 'attack'
    | 'hp'
    | 'fishing'
    | 'lamp'
    | 'gear'
    | 'transport'
    | 'spell'
    | 'block'
    | 'weapon'
    | 'stun';

import type {CommandOptions} from "@client/scripts/commandPreserveCaseMode.ts";
import type {LetterSubmitPayload} from "@shared/types/letter.ts";
import type {TransportTimerPayload, TransportApproachingPayload, TransportStopEventPayload, TransportRoutePayload, TransportDebugState, TransportTimesDebugPayload, TransportLegResetPayload} from "@client/types/transport.ts";
import type {AnsiAwareBuffer} from "@client/ansi/FormatState.ts";
import type {PluginInfo} from "@shared/types/Plugin.ts";
import type {RecordedEvent} from "@shared/recorder/Recorder.ts";
import type {Contract} from "@client/scripts/contracts.ts";
import type {InventoryAction} from "@client/scripts/inventoryActions.ts";
import type {LineTraceEntry} from "@client/lineTrace.ts";
import type {CarriageEntry} from "@client/scripts/carriage.ts";
import type {RouteSegment} from "@client/map/transportPathFinder.ts";
import type {MapLostReason} from "@client/map/types.ts";
import type {ChatEntry} from "@client/scripts/chatHistory.ts";
import type {CombatEntry, CombatMessageType} from "@client/scripts/combatWindow.ts";
import type {CoverLogEntry, CoverStateSnapshot} from "@client/scripts/coverTracker.ts";
import type {CombatStatsSnapshot} from "@client/scripts/combatStats.ts";
import type {CechySnapshot} from "@client/scripts/lvlCalc.ts";
import type {MailEntry, MailType, LetterContent} from "@client/scripts/poczta.ts";
import type {FishingStatePayload, BaitType} from "@client/scripts/fishing.ts";
import type {LootPopupPayload, GroundItem} from "@client/scripts/lootParser.ts";
import type {SyncCategory, CategoryConflictInfo, CategorySyncTimes} from "@modules/firebase/firebaseTypes";
import type {GmcpCharInfo, GmcpCharState, GmcpCharOptions, GmcpCharOptionsInfo, GmcpCharColors, GmcpRoomInfo, GmcpRoomTime, GmcpMsgType} from "./gmcpTypes";


/** The floating compass rose: hidden, the grid, or the ASCII drawing, with its exits. */
export interface CompassRoseBox {
    view: "hidden" | "grid" | "ascii";
    /** Standard exits as short directions (n, se, u…). */
    exits: string[];
    /** Of those, the ones leading back where the player came from (when that colouring is on). */
    backDirs: string[];
    specialExits: string[];
    /** Special exits leading back (when that colouring is on). */
    backSpecialExits: string[];
}
export type FirebaseSyncMetadataPayload = Partial<Record<SyncCategory, {
    exists: boolean;
    syncedAt?: string;
    deviceId?: string;
    encrypted?: boolean;
}>>;

export type SendCommandEvent = {
    command: string;
    echo?: boolean;
    options?: CommandOptions;
};

export type NotificationLevel = 'info' | 'success' | 'warning' | 'error';

export type NotificationIcon = 'sun' | 'moon';

/** Who raised a toast; the player can mute each one in the settings. */
export type NotificationSource = 'walk' | 'map' | 'clock' | 'sync' | 'trigger' | 'plugin' | 'client';

export type NotificationAction = {
    label: string;
    /** Sent like a typed command when clicked. */
    command?: string;
    onClick?: () => void;
    /** Drawn as the main button. */
    primary?: boolean;
    /** Leave the toast up after the click (its owner updates or closes it). */
    keepOpen?: boolean;
};

export type NotificationPayload = {
    text: string;
    /** Bold first line; `text` then reads as the body under it. */
    title?: string;
    /** Defaults to info. Warnings and errors still show under "do not disturb". */
    level?: NotificationLevel;
    /** In place of the level's icon, tinted to match. */
    icon?: NotificationIcon;
    /** Not shown; lets the player mute a whole kind of toast. */
    source?: NotificationSource;
    /**
     * A toast already on screen under the same key is replaced instead of a new
     * one stacking up, and counts the repeats (×3).
     */
    key?: string;
    /** With `key`: refresh the toast in place, without counting it as a repeat. */
    update?: boolean;
    /** Milliseconds on screen; scaled by the player's duration setting. */
    time?: number;
    /** Stays until closed (or replaced under its key). */
    sticky?: boolean;
    progress?: { value: number; max: number };
    actions?: NotificationAction[];
    /** Also fire an OS/browser notification (when permission allows). Defaults to false: in-app toast only. */
    system?: boolean;
};

type MultibindList = {
    list: {
        index: number;
        action: string;
        /** Key label, e.g. "ALT+1"; empty for a slot without a key. */
        label: string;
        /** The location's own bind, drink or gate bind, rather than a numbered multibind. */
        kind?: 'room' | 'drink' | 'gate';
        /** Display name of a temporary bind - shown instead of the action when set. */
        name?: string;
        /** Slot filled by a temporary (plugin) bind rather than a saved one. */
        temporary?: boolean;
        /** Slot a temporary bind asked to highlight. */
        highlight?: boolean;
    }[];
};

type MessageEventPayload = [text: string | AnsiAwareBuffer, type?: string, timestamp?: number];

type RecordingAutoStopPayload = [name: string | null, save?: boolean];
/** A manual recording asked for by an alias; the UI owns the recorder. */
export type RecordingRequest = { action: 'start'; name?: string } | { action: 'stop'; save: boolean };
/** The UI's answer to a {@link RecordingRequest}: `active` is the recording in progress before it, `started` the one it began. */
export type RecordingRequestResult = { request: RecordingRequest; active: string | null; started: string | null };

type PlaybackIndexPayload = [current: number, total: number];

type PlaybackLoopState = {
    start: number | null;
    end: number | null;
    enabled: boolean;
};

export type KnowledgeReportAction =
    | { type: "completeLibrary"; libraryId: string }
    | { type: "resetLibrary"; libraryId: string };

export type PackageStatus = {
    recipient: string;
    seconds?: number;
    location?: number;
}

type ClockUpdatePayload = {
    domain: "Empire" | "Ishtar";
    hours: number;
    minutes: number;
    /**
     * Uncertainty of the emitted time, in game minutes: the real time lies within
     * +/- this many minutes of it. 60 means only the hour is known, 0 means exact -
     * an observed sunrise or sunset pins the clock to the minute.
     */
    precision: number;
    /**
     * Real-clock epoch (ms) of the most recent observation that constrained this
     * clock - not when the event fired. The clock ticks twice a second, so every
     * update is equally recent; what differs is the age of the evidence behind it.
     * Consumers merging readings from several characters take the fresher one only
     * when its precision is at least as good.
     *
     * NOT an extrapolation anchor. `hours`/`minutes` are already the in-game time
     * as of this event, so anything carrying a reading forward measures from when
     * the reading was taken, never from here. Advancing from `measuredAt` re-adds
     * the gap between the last observation and now, and since an in-game hour is
     * 120 real seconds, every stale real minute throws the result off by half an
     * in-game day. Use this only to judge how good a reading is, never where it
     * sits in time.
     *
     * 0 before the clock has seen any reading at all.
     */
    measuredAt: number;
    /**
     * Hour of sunrise and sunset on this day, from the fitted grids in `sunModel`.
     * Not the month tables in `clock.ts` - the two schedules step independently of
     * month boundaries, so a per-month figure is wrong on a good part of the year.
     */
    sunrise: number;
    sunset: number;
    dayLabel: string;
    dayOfMonth: number;
    dayOfYear: number;
    daylight?: boolean;
    season?: number;
}

type ClockDomainActivePayload = {
    domain: "Empire" | "Ishtar";
}

type ClockMismatchPayload = {
    domain: "Empire" | "Ishtar";
    type: "sunrise" | "sunset";
    dayOfYear: number;
    expectedHour: number;
    observedHour: number; // Corrected hour (after rounding)
    observedMinutes: number; // Always 0 after correction
    indicatedHour?: string; // Raw observed hour before correction (e.g., "4:59")
}

type ClockSunEventPayload = {
    domain: "Empire" | "Ishtar";
    dayOfYear: number;
    observedHour: number;
    observedMinutes: number;
    indicatedHour?: string; // Raw observed hour before correction (e.g., "4:59")
}

type ClockSetTimePayload = {
    domain: "Empire" | "Ishtar";
    hour: number;
    minutes?: number;
    dayOfYear?: number;
}

type PluginLoadedPayload = {
    url: string;
    info: PluginInfo;
};

type PluginErrorPayload = {
    url: string;
    error: string;
};

type PluginDestroyedPayload = {
    url: string;
};

/** One enemy that came into view. */
export interface SeenEnemy {
    /** The game object (`ob_<num>`). */
    num: number;
    desc: string;
    name: string;
    guild: string;
    /** How long they were out of sight, in whole seconds; a very large number if never seen this session. */
    secondsAway: number;
    /** Not seen before in this session. */
    firstTime: boolean;
}

/**
 * An update in which enemies came into view; see the client's EnemyDetector.
 * `enemies` is the list; the rest sums it up in plain values a trigger
 * condition can test.
 */
export interface EnemySeenPayload {
    enemies: SeenEnemy[];
    /** Their names, comma separated. */
    names: string;
    count: number;
    /** The longest any of them had been out of sight. */
    secondsAway: number;
    /** At least one of them was not seen before in this session. */
    firstTime: boolean;
}

export type EnemyStatusPayload = {
    name: string;
};

/** One measured round trip: when it came back (epoch ms) and how long it took. */
export interface PingSample {
    at: number;
    ms: number;
    /** The first round trip after (re)connecting; the graph breaks its line before it. */
    restart?: true;
}

export interface KnownEvents {
    "enemy.seen": EnemySeenPayload;
    "enemy.paralyzed": EnemyStatusPayload;
    "enemy.paralyzed.end": EnemyStatusPayload;
    "enemy.broken_defense": EnemyStatusPayload;
    "command": string;
    "output-sent": number;
    "buffer-sent": number;
    "mapMove": void;
    "mapReady": void;
    "renderMapLocation": { locationId: number };
    "stepBack": void;
    "leadTo": number;
    /** Lead somewhere, boarding ships and coaches on the way (/prowadzt). */
    "leadToWithTransport": { roomId: number; aggressive?: boolean };
    /** Lead on to the current target, switching between /prowadz and /prowadzt. */
    "switchLeadMode": { transport: boolean; aggressive?: boolean };
    /** A route worth explaining has been drawn: which ship to board, where to get off. */
    "routePlanned": { segments: RouteSegment[]; viaFallback: boolean; aggressive: boolean; driving: boolean };
    "clearLeadTo": void;
    "tripPlanner.leadTo": [number[]];
    "tripPlanner.addStop": { roomId: number };
    "tripPlanner.popup.open": void;
    "mapPath": { segments: Array<{ path: number[]; color: string }> } | null;
    "mapTransportHops": [Array<{ fromRoomId: number; toRoomId: number; transportName: string; label?: string; color: string }> | null];
    "mapHighlights": [{ roomId: number; color: string }[]];
    "mapLostRooms": [number[]];
    /** Object ids that lost contact with reality but stayed in the world (shown with * in the object list). */
    "objects.linkdead": [number[]];
    "mapParkedCarriages": [Array<{ roomId: number; label: string }>];
    "mapCarriageBlocks": [number[]];
    "mapShowCarriageBlocks": [boolean];
    "mapLocationLabel": string;
    /** The mapper is sure the room it draws is not the room we stand in - or sure again that it is. */
    "mapPositionLost": { lost: boolean; reason: MapLostReason | null };
    "requestMapLocationLabel": void;
    /** The floating compass rose (/roza box modes), as the UI should draw it. */
    "compassRose.box": CompassRoseBox;
    /** Ask for the current "compassRose.box" (a view that mounts after the client started). */
    "requestCompassRose": void;
    "requestMapHighlights": void;
    "requestMapLostRooms": void;
    "requestMapPositionLost": void;
    "requestMapParkedCarriages": void;
    "requestMapCarriageBlocks": void;
    "requestMapPath": void;
    "notify": NotificationPayload;
    /** Closes the toast shown under this key, if any. */
    "notify.dismiss": { key: string };
    "lampTimer": number | null;
    /** The spells we are under that have warned how long they have left, soonest first. */
    "spellEffects": { name: string; seconds: number }[];
    "coverTimer": number | null;
    /** A maneuver was attempted and the 5s cover cooldown started (or restarted). */
    "cover.start": void;
    /** The cover cooldown ran out. Fires once per cooldown, unlike the per-tick `coverTimer`. */
    "cover.ready": void;
    "breakItem": { text: string; command?: string } | null;
    /** Once at each oil warning (120, 60, 30 and 10 s left), unlike the per-tick `lampTimer`. */
    "lamp.warning": { seconds: number };
    /** A spell we are under says how long it has left (see spellEffects.ts). */
    "spell.waning": { spell: string; seconds: number };
    /** A spell we are under ended. */
    "spell.ended": { spell: string };
    /** The package's delivery time ran out. */
    "package.expired": { recipient: string };
    /** Someone lost contact with reality; `stayed` = still in the world (linkdead). */
    "player.linkdead": { name: string; stayed: boolean; team: boolean };
    /** We started or stopped leading the team. Fires on the change only, unlike `isTeamLeader`. */
    "team.leader": boolean;
    /** `chat.newMessage` as plain fields, for event triggers. */
    "chat.message": { text: string; team: boolean };
    "pipeLit": boolean;
    "packageStatus": PackageStatus | null;
    "releaseGuard": boolean;
    "attackMode": "A" | "AW" | "AWR";
    "contentWidth": number;
    "enterLocation": { id: number; room: unknown; direction: string | null };
    /** Visited rooms added to a character's stored set from outside the map (sync). */
    "visitedRooms.added": { character: string; rooms: number[] };
    "highlights": [number[]];
    "multibinds": MultibindList;
    /** The action currently executed by executeFunctionalBind (latest active category). */
    "functionalBindState": { label: string; action: string } | null;
    "requestFunctionalBindState": void;
    "letterComposer": { to?: string; cc?: string; udw?: string; subject?: string; content?: string };
    "letterComposer.submit": LetterSubmitPayload;
    "letterComposer.preview": LetterSubmitPayload;
    "npc": unknown;
    "zaskTimer": { seconds: number; ok: boolean } | null;
    /** The surprise timer reached its safe threshold. Fires once per room, unlike the per-tick `zaskTimer`. */
    "zask.ready": { seconds: number };
    "moveModeChanged": number;
    "carriageModeChanged": boolean;
    "ping": number | null;
    /** The last five minutes of round trips, oldest first; re-sent with every new `ping`. */
    "pingHistory": { samples: PingSample[] };
    "transportTimer": TransportTimerPayload | null;
    "transportRoute": TransportRoutePayload | null;
    "transportDebug": TransportDebugState | null;
    "transportDebug.toggle": void;
    "transportTimesDebug": TransportTimesDebugPayload;
    "transportTimesDebug.request": void;
    "transportTimesDebug.popup.toggle": void;
    "transportTimesDebug.resetLeg": TransportLegResetPayload;
    "transportArrival": number;
    "transportDeparture": void;
    "transport.popup.open": void;
    "transport.onBoard": boolean;
    /** On board: the vehicle stopped at a stop. */
    "transport.stop": TransportStopEventPayload;
    /** Waiting at a dock: a vehicle you can board has just pulled in. */
    "transport.arrived": TransportStopEventPayload;
    /** On board: the vehicle stopped at the destination picked in the route popup. */
    "transport.destination": TransportStopEventPayload;
    /** On board: the current leg dropped under TRANSPORT_SOON_SECONDS. */
    "transport.approaching": TransportApproachingPayload;
    /** As `transport.approaching`, but only for the leg ending at the picked destination. */
    "transport.approachingDestination": TransportApproachingPayload;
    /** Route popup -> tracker: the stop label the player marked with the bell, or null. */
    "transport.target": string | null;
    "combatTimer": number | null;
    "worldDestructionTimer": number | null;
    "combatState": boolean;
    "playerDeath": void;
    "teamLeaderTargetNoAvatar": number;
    "teamLeaderTargetAvatar": void;
    "teamChange": void;
    "teamPanelStatus": { teamSize: number; missing: string[]; leader?: string };
    "isTeamLeader": boolean;
    "reset": void;
    /**
     * Which object in the room is us, or undefined while that is unknown - before the
     * first Char.Info of a session, or between a body swap and working the new id out.
     * A disconnect does not clear it; see PlayerIdentity.
     */
    "player.objectNum": number | undefined;
    /**
     * Who we are playing, as the game spells it, fired when a life starts rather
     * than on every Char.Info - a change of body is not a change of character.
     * The session logger stamps it onto the log; see PlayerIdentity.
     */
    "player.character": string;
    "refreshPositionWhenAble": void;
    "knowledgeReport": unknown | null;
    "knowledgeReport.popup.open": void;
    "knowledgeReportCurrentLibrary": string | null;
    "knowledgeDetailsReport": unknown | null;
    "knowledgeDetailsUpdated": { character: string };
    "knowledgeDetails.popup.open": void;
    /** Dokumentacja; optionally on a page (its key in docPages.ts). */
    "docs.popup.open": void | { page?: string };
    "knowledgeReportAction": KnowledgeReportAction;
    "requestKnowledgeReport": void | { character?: string };
    "requestKnowledgeDetailsReport": void;
    "knowledgeHints": { enabled: boolean; hideCompleted: boolean };
    "knowledgeTickEvent": { category: string; dative: string };
    /** Knowledge events (ticks, level changes) written from outside the knowledge script (sync). */
    "knowledgeEvents.changed": { characters: string[] };
    "knowledgeBookReport": unknown | null;
    "knowledgeBookReportAction": { type: string; bookKey: string; category: string };
    "requestKnowledgeBookReport": void | { character?: string };
    "wiedzaImportLibraries": { character: string; libraries: unknown[] };
    "wiedzaImportBooks": { character: string; books: unknown[] };
    "wiedzaImportTotalLevels": { character: string; levels: unknown[] };
    "leadToByInternalId": string;
    "sendCommand": SendCommandEvent;
    /** Run an automation script now, from its editor; `code` runs a draft instead of the saved code. */
    "automation.runScript": { id: string; code?: string };
    "printLine": string | AnsiAwareBuffer;
    "requestHerbCounts": void;
    "herbManagerClose": void;
    "herbCounts": unknown;
    "herbApplicationChanged": void;
    /** A complete /ziola_buduj scan, after persistence. */
    "herbs.build.done": Record<number, { herbs: Record<string, number>; condition?: number }>;
    /** A scan ended without replacing the previous herb database. */
    "herbs.build.failed": { reason: 'no-bags' | 'timeout' | 'busy' | 'disconnected' | 'character-changed' | 'error' };
    /** Opens the Zioła window, optionally in a given mode (`/ziola2` opens the list). */
    "herbManagerOpen": { mode?: "bags" | "list" | "effects" | "catalog" | "queues" } | void;
    "sound:play": { key: string };
    "sound:muted": boolean;
    "sound:category": SoundCategory;
    /** Read text aloud (speech synthesis). Handled by the UI; honours the TTS settings and mute. */
    "tts:speak": { text: string };
    /** Stop reading aloud and drop anything queued. */
    "tts:stop": void;
    "playSound": SoundCategory;
    "line-start": void;
    "mobileButtonsSettings": unknown;
    "mobileButtonsResetPosition": void;
    "desktopButtonsSettings": unknown;
    "orderTimer": number | null;
    "pauserStart": void;
    "pauserEnd": void;
    "client.connect": void;
    "client.disconnect": void;
    "open": Event;
    "close": CloseEvent;
    "error": unknown;
    "gmcp": { path: string; value: unknown };
    "recording.start": string;
    "recording.stop": boolean | undefined;
    "recording.loaded": { name: string; length: number };
    "recording.auto.start": string | null | undefined;
    "recording.auto.stop": RecordingAutoStopPayload;
    "recording.request": RecordingRequest;
    "recording.request.done": RecordingRequestResult;
    "playback.stop": void;
    "playback.pause": void;
    "playback.resume": void;
    "playback.start": number | undefined;
    "playback.speed": number;
    "playback.index": PlaybackIndexPayload;
    "playback.loop.updated": PlaybackLoopState;
    "playback.event": RecordedEvent;
    "playback.timer": { delay: number; startTime: number };
    "message": MessageEventPayload;
    "attackQueueChange": number[];
    "clearAttackQueue": void;
    "addToAttackQueue": number;
    "removeFromAttackQueue": number;
    "parsedObjects": void;
    "parsedNums": { nums: number[] };
    "kill": { killer: "ME" | "TEAM" | "OTHER" };
    "enemyKilled": { objNum: number; killer: "ME" | "TEAM" | "OTHER"; hasBody?: boolean; enemyDesc?: string };
    "allEnemiesKilled": void;
    "plugin:loaded": PluginLoadedPayload;
    "plugin:error": PluginErrorPayload;
    "plugin:destroyed": PluginDestroyedPayload;
    "clock.update": ClockUpdatePayload;
    "clock.domain.active": ClockDomainActivePayload;
    "clock.popup.open": { domain?: "Empire" | "Ishtar" };
    /** Widget edit mode on or off; without `on`, toggle it (/widzety). */
    "widgets.edit": { on?: boolean };
    "clock.mismatch": ClockMismatchPayload;
    /**
     * The sky changed in our domain while we watched. Fires even when the clock
     * is unset or too far off for `clock.sunrise`/`clock.sunset`, which only
     * fire once the flip can be placed on the clock.
     */
    "clock.daylightChange": { domain: "Empire" | "Ishtar"; type: "sunrise" | "sunset" };
    "clock.sunrise": ClockSunEventPayload;
    "clock.sunset": ClockSunEventPayload;
    "clock.parsedTime": { domain: "Empire" | "Ishtar"; hour: number; dayOfYear: number };
    "clock.setTime": ClockSetTimePayload;
    /** The game announced the last world rebirth ("Swiat odrodzil sie: ..."); Unix time in seconds */
    "systemRebirth": number;
    "contracts.popup.open": { contracts: Contract[]; currentLocationId: number | null };
    "contracts.updated": { contracts: Contract[] };
    "contracts.remove": { id: string };
    "carriages.popup.open": { carriages: CarriageEntry[]; currentLocationId: number | null };
    "carriages.updated": { carriages: CarriageEntry[] };
    "carriages.remove": { key: string };
    "carriages.request": void;
    "carriageBlocks.changed": void;
    "carriageBlocks.popup.open": void;
    "carriageRoute": { transfer: number; driveRooms: number; walkRooms: number; destinationBlocked: boolean; boarding: string | null };
    "carriageRouteStep": { nextCommand: string | null; atTransfer: boolean };
    "fishing.popup.open": FishingStatePayload;
    "fishing.state": FishingStatePayload;
    "fishing.cast": { bait: BaitType };
    "fishing.pull": void;
    "fishing.strike": void;
    "packageReceiver.popup.open": void;
    "pluginButtonMacrosChanged": void;
    "pluginButtonMacroStateChanged": { macroType: string; newState: string; oldState: string | undefined };
    "pluginTriggerMacrosChanged": void;
    "shortcuts.addWithRoom": { roomId: number };
    "locationNote.edit": { roomId: number; roomName?: string; areaName?: string };
    "locationNote.open": { roomId: number };
    "locationNote.changed": { roomId: number };
    "pluginLocationNote.changed": { roomId: number; pluginId: string };
    "chat.newMessage": ChatEntry;
    "chat.cleared": void;
    "chat.popup.open": void;
    "combat.newMessage": CombatEntry;
    "combat.cleared": void;
    "combat.popup.open": void;
    "combatStatus.popup.open": void;
    "layout.toggleLock": void;
    "combat.settingsChanged": Record<CombatMessageType, boolean>;
    "stat.updated": CombatStatsSnapshot;
    "stat.cleared": void;
    "stat.popup.open": void;
    "postepy.updated": unknown;
    "postepy.popup.open": void;
    "cechy.read": CechySnapshot;
    "cechy.history.updated": void;
    "cechy.popup.open": void;
    "cechy.enableModifiers": void;
    "postepy2.updated": void;
    "postepy2.popup.open": void;
    "zlom.updated": void;
    "zlom.snapshotReplaced": void;
    "zlom.popup.open": void;
    "enemyResistances.popup.open": void;

    /** Full cover-graph snapshot plus the roster it applies to - emitted on every change. */
    "cover.state": CoverStateSnapshot;
    /** One append-only line for the cover debug log. */
    "cover.event": CoverLogEntry;
    "cover.popup.open": void;
    /** Start (true) or stop (false) recording what triggers do to each line. */
    "lineTrace.enable": boolean;
    /** One game line (or GMCP text group) and every trigger that matched it. */
    "lineTrace.entry": LineTraceEntry;
    "lineInspector.popup.open": void;
    "oswajanie.updated": void;
    "oswajanie.popup.open": { view?: "animals" | "history" | "help"; animal?: string };
    "zabici.updated": unknown;
    "zabici.popup.open": void;
    "zabici2.updated": unknown;
    "zabici2.popup.open": void;
    "deposits.updated": void;
    "deposits.popup.open": { filter?: string };
    "skroty.popup.open": void;
    "peopleBrowser.popup.open": void;
    "dataSources.popup.open": void;
    "map.centerOn": { roomId: number };
    /** `uncertain`: a best guess, so the map goes there marked as lost. */
    "map.setLocation": { roomId: number; uncertain?: boolean };
    "mapLabelVisibility": boolean;
    "mapAlwaysShowNote": boolean;
    "mapShowGrid": boolean;
    "mapShowAreaExitLabels": boolean;
    "mapShowTransportStops": boolean;
    "objectListViewMode": "list" | "card" | "compact" | "compact-dots" | "raid" | "nearby";
    "objectList.showWeaponState": boolean;
    "objectList.showCoverTimer": boolean;
    "objectList.showOrderTimer": boolean;
    "objectList.showZaskTimer": boolean;
    "objectList.togglePip": void;
    "objectList.pipActiveChanged": boolean;
    "objectListDemo.popup.open": void;
    /** Demo popup -> client: replace the attack queue (drives the gold next-target mark). */
    "objectListDemo.setQueue": { ids: number[] };
    "layoutManagerStateChanged": { type?: 'import' } | void;
    "walker.popup.open": void;
    "walker.update": WalkerState;
    "poczta.popup.open": void;
    "poczta.fetch": { type: MailType };
    "poczta.loaded": { type: MailType; mails: MailEntry[] };
    "poczta.read": { number: number };
    "poczta.letter.loaded": LetterContent;
    "poczta.delete": { number: number };
    "poczta.deleted": { numbers: number[] };
    "roomInfo.popup.open": { roomId: number };
    "staticmap.popup.open": { roomId?: number; areaId?: number; instanceId?: string };
    /** Opens the AI assistant panel; `question` (from `/pomoc <pytanie>`) is asked immediately. */
    "assistant.popup.open": { question?: string; seedTriggerText?: string } | void;
    "mapDataChanged": void;
    "walker.stop": void;
    "walker.resume": void;
    "walker.setDelay": number;
    "walker.faster": void;
    "walker.slower": void;
    // Lua gag events - combat/blocking
    "tryingToBlock": string;
    "hasBlocked": string;
    "ateamFightingWithNoWeapon": void;
    // Lua gag events - weapon knockoff
    "canWieldAfterKnockOff": void;
    "weaponKnockedOff": void;
    "weaponKnockedOffNekroTilea": void;
    "weapon_state": boolean;
    // Every combat gag (Lua and TS) as it is applied: gag type (moje_ciosy, ...), prefix, raw line
    // finisher: the prefix is the killing-blow prefix the player set (FIN by default)
    "combat.gag": { type: string; prefix: string; text: string; finisher?: boolean };
    // Lua gag events - stun
    "stunStart": void;
    "stunEnd": void;
    // Team follow events
    "followSpecialExit": { exit: string };
    // Lua gag events - maneuver
    "maneuverAttempted": void;
    // Loot events
    "loot.popup.open": LootPopupPayload;
    "loot.popup.closed": void;
    "loot.cleared": void;
    "loot.ground.open": { items: GroundItem[] };
    // Container contents seen in game output - fires whether or not pretty containers is on
    "containers.listed": { container: string; items: { name: string; count: string | number }[] };
    /** The tracked inventory changed - read it with getInventoryState() */
    "inventory.updated": void;
    /** An `i` reply was just read in full: what is worn, held and carried is as it says */
    /** A full `i` reply; `unknown` are its lines no pattern or złom `i` line knows */
    "inventory.read": { lines: string[]; unknown: string[] };
    /** The worn armour changed - read it with getWornArmor() */
    "armor.updated": void;
    "armor.popup.open": void;
    "inventory.popup.open": void;
    /** Ask for a hidden `i` */
    "inventory.refresh": void;
    /** Look into one carried container, by its InventoryEntry.key */
    "inventory.inspect": { key: string };
    /** Ask the game with `ocen` which number it gives each bag of a kind (plecak, ...), hidden */
    "inventory.verify": { noun: string };
    /** Something done from the inventory window: drop, open, close, or move into or out of a bag */
    "inventory.action": InventoryAction;
    /** The game refused something the window asked for, in its own words */
    "inventory.failed": { text: string };
    /** The game confirmed something went into or out of a bag */
    "inventory.moved": { kind: "put" | "take" };
    "profession.popup.open": void;
    "profession.updated": void;
    "sunTracker.popup.open": { domain?: "Empire" | "Ishtar" } | void;
    "sunTracker.updated": { domain: "Empire" | "Ishtar" } | void;
    "sunCalc.popup.open": void;
    "calendar.popup.open": void;
    // Firebase real-time sync listener events
    "firebase.sync.metadata": FirebaseSyncMetadataPayload;
    "firebase.sync.applied": { categories: SyncCategory[] };
    "firebase.sync.conflict": { conflicts: CategoryConflictInfo[] };
    "firebase.sync.pendingPassphrase": { categories: SyncCategory[] };
    "firebase.sync.error": { message: string };
    "firebase.sync.uploaded": { categories: SyncCategory[]; timestamps: CategorySyncTimes; encrypted: boolean; auto: boolean };
    "firebase.autosync.pending": { pending: boolean };
    "firebase.listener.status": { active: boolean };
    "flushLines": [groups: { text: string; type: string }[], options?: { timestamp?: number }];
    "socket.incoming": string;
    /** Session metadata from the resumable proxy: whether we resumed, what was lost. */
    "proxy.session": import("@shared/socket").SessionControl;
    /**
     * Milliseconds the session proxy clock runs ahead of this machine (negative: behind),
     * estimated from frame timestamps. Diagnostic - the correction itself is applied in
     * MudClient before any script sees an event time.
     */
    "proxy.clockOffset": number;
    "socket.outgoing": string;
    /** A line of input went out to the game (passwords included) - what the game's idle timer counts. */
    "socket.sent": void;
    "telnet.echo": boolean;
    /** A script suggests a command for the command line; it lands only on an empty line or over its own earlier suggestion. */
    "commandInput.fill": string;
    "playback.incomingData": [data: string, options?: { timestamp?: number }];
    "helperHotkey": [id: string, key: string];
    /** Helper system only */
    "helperBind": string;
    "executeFunctionalBind": void;
}

export interface WalkerState {
    active: boolean;
    paused: boolean;
    path: number[];
    currentIndex: number;
    target: number | null;
    delay: number;
}

export interface ObjectData {
    avatar?: boolean
    hp?: number
    enemy?: boolean
    attack_num?: number
    team?: boolean
    team_leader?: boolean
    avatar_target?: boolean
    attack_target?: boolean
    defense_target?: boolean
    hidden?: boolean
    can_see_in_room?: boolean
    paralyzed?: boolean
    editing?: boolean
}

type GmcpMsgEvents = {
    [K in GmcpMsgType as `gmcp_msg.${K}`]: AnsiAwareBuffer;
};

export type ClientEvents = KnownEvents & GmcpMsgEvents & {
    "gmcp.objects.data": Map<number, ObjectData>
    "gmcp.objects.nums": [number[]];
    "gmcp.char.info": GmcpCharInfo;
    "gmcp.char.state": GmcpCharState;
    "gmcp.char.options": GmcpCharOptions;
    "gmcp.char.options.info": GmcpCharOptionsInfo;
    "gmcp.char.colors": GmcpCharColors;
    "gmcp.room.info": GmcpRoomInfo;
    "gmcp.room.time": GmcpRoomTime;
    "gmcp.core.ping": void;
    [key: `gmcp.${string}`]: unknown;
    [key: `gmcp_msg.${string}`]: AnsiAwareBuffer;
};
