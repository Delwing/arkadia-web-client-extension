import type {
    ShellSettings,
    RenderSettings,
    MapSettings,
    BehaviorSettings,
    ChromeSettings,
    DeviceViewSettings,
} from './uiSettingsTypes';

// Default values for the portable settings slices, plus the explicit field-key
// lists that drive the settings accessors (@modules/core/settings). These live
// in @shared so both the client and any UI can use them
// without importing @web. Stock-chrome defaults stay in @web/defaultUiSettings
// (they reference stock-only values like the footer component list).

export const defaultShellSettings: ShellSettings = {
    wakeLock: true,
    fightTitleIcon: true,
    hapticFeedback: true,
    inGameUpdateNotice: false,
    toastPosition: 'top-right',
    toastDurationScale: 1,
    toastMaxVisible: 4,
    toastMutedSources: [],
    toastDoNotDisturb: false,
};

export const defaultRenderSettings: RenderSettings = {
    fontFamily: 'default',
    customFontUrl: '',
    customFontFamily: '',
    systemFontFamily: '',
    uploadedFontFamily: '',
    xtermPalette: 'arkadia',
    colorTheme: 'default',
    outputBackground: '#242424',
    backgroundImage: 'theme',
    backgroundImageShade: 60,
    outputBottomPadding: 0,
    showTimestamps: false,
    highlightMessageBlocks: false,
    characterPlaque: false,
    objectListCoverMarkers: true,
    functionalBindOutput: 'full',
    functionalBindTemplate: 'bind {key}: {action}',
    functionalBindColor: '#00ffaf',
    functionalBindKeyColor: '#ffd787',
    functionalBindActionColor: '',
    functionalBindInFooter: false,
    commandEcho: true,
    clearInputOnSend: false,
    autoLowercaseCommands: false,
    soundCategories: {},
    customBeepSoundKey: undefined,
};

export const defaultMapSettings: MapSettings = {
    mapRoomSize: 0.6,
    mapLineWidth: 0.025,
    mapPlayerMarkerStrokeColor: '#00e5b2',
    mapPlayerMarkerStrokeAlpha: 1,
    mapPlayerMarkerFillColor: '#00e5b2',
    mapPlayerMarkerFillAlpha: 0,
    mapPlayerMarkerStrokeWidth: 0.1,
    mapPlayerMarkerSizeFactor: 1.7,
    mapPlayerMarkerDashEnabled: true,
    mapHighlightStrokeAlpha: 1,
    mapHighlightFillAlpha: 0,
    mapHighlightStrokeWidth: 0.1,
    mapHighlightSizeFactor: 1.425,
    mapHighlightDashEnabled: true,
    mapHighlightShape: 'match',
    mapRoomShape: 'rectangle',
    mapBackgroundColor: '#000000',
    mapLineColor: '#e1ffe1',
    mapCurrentRoomColor: '#784800',
    pathFindingAlgorithm: 'dijkstra',
    highlightCurrentRoom: true,
    mapShadowMarker: false,
    mapStepQueueCorrection: false,
    labelRenderMode: 'data',
    transparentLabels: true,
    emojiLabels: false,
};

// Device-scoped view prefs. Stored inside the device-scoped `uiSettings` blob
// (part of ChromeSettings), so they are read/written through the deviceView
// accessor rather than the portable render/map slices — keeping font size, map
// zoom, and buffer size per-device instead of syncing across devices.
export const defaultDeviceViewSettings: DeviceViewSettings = {
    contentFontSize: 0.775,
    mapScale: 0.30,
    outputMaxElements: 5000,
    pingInterval: 3,
};

export const defaultBehaviorSettings: BehaviorSettings = {
    explorationMode: false,
    instantMove: true,
    drinkableAsFunctionalBind: true,
    gateAsFunctionalBind: false,
    dismountOnRefusedRide: false,
    carriageRouteBinds: true,
    teamNumberingMode: 'letters',
    objectContextMenuCommands: ['ob', 'ocen', 'zapros', 'wskaz'],
    pushOnlyWhenHidden: false,
    crowdContribute: false,
    triggerPrefilter: 'on',
};

// Explicit key lists (include optional fields, so accessors pick them out of a
// stored blob even when the default omits them).
export const shellSettingsKeys = [
    'wakeLock', 'fightTitleIcon', 'hapticFeedback', 'inGameUpdateNotice',
    'toastPosition', 'toastDurationScale', 'toastMaxVisible', 'toastMutedSources', 'toastDoNotDisturb',
] as const satisfies readonly (keyof ShellSettings)[];

export const renderSettingsKeys = [
    'fontFamily', 'customFontUrl', 'customFontFamily', 'systemFontFamily', 'uploadedFontFamily',
    'xtermPalette', 'colorTheme', 'customThemeColor', 'outputBackground', 'outputTextColor',
    'backgroundImage', 'backgroundImageShade',
    'outputBottomPadding', 'showTimestamps', 'highlightMessageBlocks', 'characterPlaque', 'objectListCoverMarkers', 'commandEcho',
    'functionalBindOutput', 'functionalBindTemplate', 'functionalBindColor',
    'functionalBindKeyColor', 'functionalBindActionColor', 'functionalBindInFooter',
    'clearInputOnSend', 'autoLowercaseCommands', 'soundCategories', 'customBeepSoundKey',
] as const satisfies readonly (keyof RenderSettings)[];

export const mapSettingsKeys = [
    'mapRoomSize', 'mapLineWidth', 'mapPlayerMarkerStrokeColor',
    'mapPlayerMarkerStrokeAlpha', 'mapPlayerMarkerFillColor', 'mapPlayerMarkerFillAlpha',
    'mapPlayerMarkerStrokeWidth', 'mapPlayerMarkerSizeFactor', 'mapPlayerMarkerDashEnabled',
    'mapHighlightStrokeAlpha', 'mapHighlightFillAlpha', 'mapHighlightStrokeWidth',
    'mapHighlightSizeFactor', 'mapHighlightDashEnabled', 'mapHighlightShape', 'mapRoomShape',
    'mapBackgroundColor', 'mapLineColor', 'mapCurrentRoomColor', 'pathFindingAlgorithm', 'highlightCurrentRoom',
    'mapShadowMarker', 'mapStepQueueCorrection', 'labelRenderMode', 'transparentLabels', 'emojiLabels',
] as const satisfies readonly (keyof MapSettings)[];

export const behaviorSettingsKeys = [
    'explorationMode', 'instantMove', 'drinkableAsFunctionalBind', 'gateAsFunctionalBind',
    'dismountOnRefusedRide', 'carriageRouteBinds',
    'teamNumberingMode', 'objectContextMenuCommands', 'pushOnlyWhenHidden', 'crowdContribute', 'triggerPrefilter',
] as const satisfies readonly (keyof BehaviorSettings)[];

// Device-scoped view prefs read/written through the deviceView accessor. Kept
// distinct from the portable slices so they never move out of `uiSettings`
// during the v10 split migration (they are absent from the slice key-lists).
export const deviceViewSettingsKeys = [
    'contentFontSize', 'mapScale', 'outputMaxElements', 'pingInterval',
] as const satisfies readonly (keyof DeviceViewSettings)[];

// Stock-UI chrome stays in the `uiSettings` key. This list drives the save()
// fan-out (which writes chrome fields back to `uiSettings`). It includes the
// device-scoped view prefs above, so save() persists them to `uiSettings`.
export const chromeSettingsKeys = [
    'contentFontSize', 'mapScale', 'outputMaxElements', 'pingInterval',
    'objectsFontSize', 'buttonSize', 'showButtons', 'showVoiceButton', 'tabCompletionHint', 'tabCompletionMode', 'mapHeight', 'mapPosition',
    'footerMode', 'footerLayout', 'footerLayoutTweaks', 'footerCustomLayout', 'footerCustomBase', 'footerComponents', 'footerButtons', 'footerUrgentChipsFirst', 'footerBindsScale', 'footerStatusScale', 'mobileFooterCompact', 'mobileFooterExpand', 'keepMultibindsVisible', 'multibindKeyHints', 'splitViewEnabled', 'splitViewHeight',
    'showCombatTimer', 'showTransportLabel',
    'alwaysVisibleBars', 'barOrder',
    'ttsEnabled', 'ttsVoice', 'ttsRate', 'ttsPitch', 'ttsVolume', 'ttsInterrupt',
] as const satisfies readonly (keyof ChromeSettings)[];
