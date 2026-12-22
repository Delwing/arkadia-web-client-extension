import type { NotificationSource, SoundCategory } from '@shared/events/clientEvents';
import type { FooterLayout, FooterLayoutChoice, FooterLayoutTweakSet, FooterPresetId } from '@shared/footerLayoutTypes';

// UI settings type definitions.
//
// These live in `@shared` (UI-neutral) so that lower layers — the storage
// schema in `@modules` and the client's plugin API — can reference the settings
// shape without importing `@web`. The concrete default values still live in
// `@web/defaultUiSettings`, which re-exports these types for existing importers.

// string = custom sound key, null = disabled, missing key = default beep
export type SoundCategories = Partial<Record<SoundCategory, string | null>>;

export type MapPosition = 'top-overlay' | 'bottom-overlay' | 'right-overlay' | 'left-overlay' | 'top' | 'bottom' | 'right' | 'left';

export type UiFontSelection = 'default' | 'fira-code' | 'jetbrains-mono' | 'cascadia-mono' | 'vera-sans-mono' | 'custom' | 'system' | 'uploaded';

export type MapRoomShape = 'rectangle' | 'circle' | 'roundedRectangle';

export type MapHighlightShape = 'match' | 'rectangle' | 'roundedRectangle' | 'circle';

export type PathFindingAlgorithm = 'dijkstra' | 'astar';

export type BackgroundImage = 'theme' | 'none' | 'uploaded';

export type ColorTheme = 'default' | 'fantasy' | 'forest' | 'icy' | 'gray' | 'dark-neutral' | 'light-parchment' | 'light-silver' | 'forged' | 'custom-dark';

export interface FooterComponentConfig {
    id: string;
    visible: boolean;
    order: number;
    /** Keeps the chip in its place, dimmed, while it has nothing to show. Hidden (`visible: false`) wins. */
    alwaysVisible?: boolean;
}

/** A button the player put next to the command line (see footerButtonRegistry). */
export interface FooterButtonConfig {
    id: string;
    label: string;
    /** Sent on click: a command, an alias, anything the command line accepts. */
    command: string;
    tone?: 'neutral' | 'accent' | 'danger';
    /** Flag this button lights up from, flipped by a trigger, script or plugin. */
    state?: string;
    /** Kept in the settings list but left out of the footer. */
    hidden?: boolean;
    order?: number;
}

// UiSettings is decomposed into concern-scoped slices so each can be owned,
// stored, and synced independently (see the settings accessors in
// @modules/core/settings and the decomposition plan). `UiSettings` remains the
// full shape as the intersection of the slices, so existing consumers are
// unaffected. The intersection also makes the partition self-checking: if a
// field is dropped or misassigned, defaultUiSettings stops type-checking.

/** Document/browser-shell flags — relevant to any UI's outer frame. */
export interface ShellSettings {
    wakeLock: boolean;
    fightTitleIcon: boolean;
    hapticFeedback: boolean;
    /** Also announce a new deployment in the game output, not only on the login screen. */
    inGameUpdateNotice: boolean;
    /** Corner of the game output the toasts stack in. */
    toastPosition: ToastPosition;
    /** Multiplies how long a toast stays on screen. */
    toastDurationScale: number;
    /** Toasts shown at once; the rest wait behind a "+N" pill. */
    toastMaxVisible: number;
    /** Sources whose toasts are not shown at all. */
    toastMutedSources: NotificationSource[];
    /** Only warnings and errors pop up. */
    toastDoNotDisturb: boolean;
}

export type ToastPosition = 'top-left' | 'top-right' | 'bottom-right' | 'bottom-center';

/** Terminal output + input rendering — portable across UIs. */
export interface RenderSettings {
    fontFamily: UiFontSelection;
    customFontUrl: string;
    customFontFamily: string;
    /** Installed font picked by name (fontFamily 'system'). */
    systemFontFamily: string;
    /** Family of the font files uploaded on this device (fontFamily 'uploaded'); the files themselves are not synced. */
    uploadedFontFamily: string;
    xtermPalette: 'arkadia' | 'proper';
    colorTheme: ColorTheme;
    customThemeColor?: string;
    outputBackground: string;
    /** Colour of game text that carries no ANSI colour of its own; unset follows the theme. */
    outputTextColor?: string;
    /** Image under the output: the theme's (Kuźnia's stone), none, or one uploaded on this device (not synced). */
    backgroundImage: BackgroundImage;
    /** How dark the image is shaded, 0-90 (%), so the text stays legible. */
    backgroundImageShade: number;
    outputBottomPadding: number;
    showTimestamps: boolean;
    /** Set apart whole reply blocks (inventory, loot, descriptions, …). */
    highlightMessageBlocks: boolean;
    /** A card with the character's name, race and guilds in the output on login. */
    characterPlaque: boolean;
    /** Shield after enemies covered against us / against teammates in the object list. */
    objectListCoverMarkers: boolean;
    functionalBindOutput: 'full' | 'compact' | 'hidden';
    /** {key} and {action} are substituted without interpreting commands or markup. */
    functionalBindTemplate: string;
    functionalBindColor: string;
    functionalBindKeyColor: string;
    /** Empty means the normal output text color. */
    functionalBindActionColor: string;
    functionalBindInFooter: boolean;
    commandEcho: boolean;
    clearInputOnSend: boolean;
    autoLowercaseCommands: boolean;
    soundCategories?: SoundCategories;
    customBeepSoundKey?: string;
}

/** Map rendering — portable across UIs that draw a map. */
export interface MapSettings {
    mapRoomSize: number;
    mapLineWidth: number;
    mapPlayerMarkerStrokeColor: string;
    mapPlayerMarkerStrokeAlpha: number;
    mapPlayerMarkerFillColor: string;
    mapPlayerMarkerFillAlpha: number;
    mapPlayerMarkerStrokeWidth: number;
    mapPlayerMarkerSizeFactor: number;
    mapPlayerMarkerDashEnabled: boolean;
    mapHighlightStrokeAlpha: number;
    mapHighlightFillAlpha: number;
    mapHighlightStrokeWidth: number;
    mapHighlightSizeFactor: number;
    mapHighlightDashEnabled: boolean;
    mapHighlightShape: MapHighlightShape;
    mapRoomShape: MapRoomShape;
    mapBackgroundColor: string;
    mapLineColor: string;
    mapCurrentRoomColor: string;
    pathFindingAlgorithm: PathFindingAlgorithm;
    highlightCurrentRoom: boolean;
    /** Experiment: mark the room the shadow step queue (StepShadow) believes we are in. */
    mapShadowMarker: boolean;
    /** Experiment: move the map to the shadow step queue's room whenever the game's answers say they disagree. */
    mapStepQueueCorrection: boolean;
    labelRenderMode: 'image' | 'data' | 'none';
    transparentLabels: boolean;
    emojiLabels: boolean;
}

export type MobileFooterExpandSetting = 'toggle' | 'expanded' | 'collapsed';

export type MultibindKeyHints = 'auto' | 'always' | 'never';

/** Movement / command / team behaviour the client and scripts act on. */
export interface BehaviorSettings {
    explorationMode: boolean;
    instantMove: boolean;
    drinkableAsFunctionalBind: boolean;
    gateAsFunctionalBind: boolean;
    /** Repeat a refused ride to get off and walk it instead, as two commands. */
    dismountOnRefusedRide: boolean;
    /** Offer the next step, or the way out, on the functional bind while leading by carriage. */
    carriageRouteBinds: boolean;
    teamNumberingMode: 'letters' | 'numbers';
    objectContextMenuCommands: string[];
    /**
     * Hold back push notifications while the client tab is on screen.
     *
     * Off by default: someone who paired a phone generally wants the alert
     * whether or not a tab happens to be focused — walking to the kitchen does
     * not hide the tab.
     */
    pushOnlyWhenHidden: boolean;
    /**
     * Send this player's zlom list and the odmiany they saw to the shared
     * crowd database (@modules/crowd). Off until the player opts in.
     */
    crowdContribute: boolean;
    /**
     * Literal prefilter for regex triggers (src/client/triggerPrefilter.ts): 'on'
     * skips a regex when the line lacks text every match must contain, 'off' runs
     * every regex, 'verify' runs every regex and reports loudly when the prefilter
     * would have skipped one that matched.
     */
    triggerPrefilter: TriggerPrefilterMode;
}

export type TriggerPrefilterMode = 'on' | 'off' | 'verify';

/**
 * Device-scoped view preferences. Physically stored in the device-scoped
 * `uiSettings` blob (they are part of `ChromeSettings`), so font size, map zoom,
 * and output-buffer size stay tuned per physical device instead of syncing
 * across all of a user's devices like the portable render/map slices do.
 */
export interface DeviceViewSettings {
    contentFontSize: number;
    mapScale: number;
    outputMaxElements: number;
    /**
     * Seconds between latency pings (the connection chip's number and graph); 0 turns
     * them off. Per device because on mobile data a ping every few seconds keeps the
     * modem from ever dropping back to idle, while on a desktop it costs nothing.
     */
    pingInterval: number;
}

/** Stock-UI chrome — layout/panels specific to the bundled web UI. */
export interface ChromeSettings extends DeviceViewSettings {
    objectsFontSize: number;
    /** @deprecated Migrated to mobileButtonSettings.buttonSize */
    buttonSize?: number;
    showButtons: boolean;
    /** Mic button in the command bar. Off leaves the bar without dictation. */
    showVoiceButton: boolean;
    /** Dimmed hint after the caret of what Tab would complete. */
    tabCompletionHint: boolean;
    /** How Tab and the right arrow take a completion (see CommandLineEngine's TabCompletionMode). */
    tabCompletionMode: 'cycle' | 'word' | 'whole';
    mapHeight: number;
    mapPosition: MapPosition;
    footerMode: number;
    /**
     * Which footer layout is drawn (see @shared/footerLayoutTypes). Unset, the
     * theme's own: the classic one, or the forge plate under Kuźnia.
     * `custom` draws footerCustomLayout.
     */
    footerLayout?: FooterLayoutChoice;
    /** The player's own layout, built in the footer layout editor. */
    footerCustomLayout?: FooterLayout;
    /** The preset footerCustomLayout was made from; "Przywróć" goes back to it. */
    footerCustomBase?: FooterPresetId;
    /** The player's adjustments to each layout (Stopka -> Układ stopki). */
    footerLayoutTweaks?: FooterLayoutTweakSet;
    footerComponents: FooterComponentConfig[];
    /** The player's own buttons beside the command line; empty out of the box. */
    footerButtons: FooterButtonConfig[];
    /**
     * Pull warn/danger chips to the front of the footer (danger first), each
     * group in the configured order. Off by default: chips keep their
     * configured slot whatever their tone, so they do not jump around.
     */
    footerUrgentChipsFirst: boolean;
    /**
     * Zoom factors for the two footer rows (1 = stock size): the location-bind
     * pills and the status line (vitals and chips). Applied as CSS `zoom`, so
     * text, heights, icons and padding grow together (footer.css).
     */
    footerBindsScale: number;
    footerStatusScale: number;
    /**
     * The phone footer: two fixed-height scrolling rails plus compact stat
     * meters, instead of the desktop footer's one wrapping row. On by default;
     * off restores the old layout on narrow screens. Desktop is unaffected
     * either way. See src/web/mobileFooter.ts.
     */
    mobileFooterCompact: boolean;
    /**
     * How that footer folds: 'toggle' rests folded with the expander offered,
     * 'expanded' / 'collapsed' pin it open or shut and drop the expander.
     */
    mobileFooterExpand: MobileFooterExpandSetting;
    keepMultibindsVisible: boolean;
    /**
     * Whether the location-bind pills lead with their keyboard shortcut.
     * 'auto' shows them only where a physical keyboard can be found (see
     * @shared/dom/hardwareKeyboard); 'always' / 'never' settle it by hand.
     */
    multibindKeyHints: MultibindKeyHints;
    /** Scrolled-up views (output, Walka, Czat, plugin scrollbacks) show the newest lines in a pane at the bottom. */
    splitViewEnabled: boolean;
    splitViewHeight?: number;
    showCombatTimer?: boolean;
    showTransportLabel?: boolean;
    alwaysVisibleBars: string[];
    barOrder: string[];
    /**
     * Speech synthesis for `speak` trigger macros (and `tts:speak` from plugins).
     * Device-scoped on purpose: the installed voices differ per device, so a
     * voice picked on the desktop means nothing on the phone.
     */
    ttsEnabled: boolean;
    /** `voiceURI` of the chosen voice; empty picks a Polish voice, else the browser default. */
    ttsVoice: string;
    ttsRate: number;
    ttsPitch: number;
    ttsVolume: number;
    /** A new message cuts off the one being read instead of queueing after it. */
    ttsInterrupt: boolean;
}

export type UiSettings = ShellSettings & RenderSettings & MapSettings & BehaviorSettings & ChromeSettings;
