import {ensureFontLoaded, isUiFontSelection, resolveOutputFontFamily, selectedFontName} from "./fontLoader";
import {setUploadedFontActive} from "./fonts/uploadedFont";
import {applyBackdrop} from "./backdrop";
import type { SoundCategory } from '@shared/events/clientEvents.ts';
import type { SoundCategories } from './defaultUiSettings';
import {
    defaultFooterComponents,
    defaultUiSettings,
    type ColorTheme,
    type FooterButtonConfig,
    type FooterComponentConfig,
    type MapHighlightShape,
    type MapRoomShape,
    type BackgroundImage,
    type PathFindingAlgorithm,
    type UiSettings
} from "./defaultUiSettings";
import {globalStorage} from "@modules/core/storage";
import {getEmbeddedMap} from "./embedRegistry";
import {
    setShellSettings,
    setRenderSettings,
    setMapSettings,
    setBehaviorSettings,
} from "@modules/core/settings";
import {chromeSettingsKeys} from "@shared/settingsDefaults";
import {setSplitPaneEnabled} from "@shared/dom/splitPaneSetting.ts";
import {getOutputHandler} from "@web/app/shell/outputHandle.ts";
import {FOOTER_PRESET_IDS, type FooterLayoutChoice, type FooterLayoutTweakSet, type FooterPresetId} from "@shared/footerLayoutTypes.ts";
import {sanitizeFooterLayout} from "@shared/footerLayoutSanitize.ts";
import {loadLayoutState} from "@web/layout";
import {OBJECT_LIST_OTHERS_ID} from "@web/layout/types.ts";
import {getWindowBackground, subscribeToWindowSetting, WINDOW_BACKGROUND_KEY, windowBackgroundRgba} from "@web/layout/windowSettings.ts";
import {applyCustomTheme, generateRandomColor, removeCustomTheme} from "./themes/randomTheme";
import {normalizeFunctionalBindPresentation} from "@shared/functionalBindPresentation.ts";
import {normalizeToastSettings} from "@web/notifications/toastSettings.ts";

// Re-export for backwards compatibility
export { defaultUiSettings, defaultFooterComponents, type UiSettings, type FooterComponentConfig, type MapHighlightShape, type MapRoomShape, type PathFindingAlgorithm, type ColorTheme } from "./defaultUiSettings";

export const ALL_SOUND_CATEGORIES: SoundCategory[] = [
    'attack', 'hp', 'fishing', 'lamp', 'gear',
    'transport', 'spell', 'block', 'weapon', 'stun',
];

export function formatBytes(bytes: number): string {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return Math.round((bytes / Math.pow(k, i)) * 100) / 100 + ' ' + sizes[i];
}

export function calculateBase64Size(dataUrl: string): number {
    const base64String = dataUrl.split(',')[1] || '';
    const padding = (base64String.match(/=/g) || []).length;
    return (base64String.length * 3 / 4) - padding;
}

export const mapPositions = [
    'top-overlay',
    'bottom-overlay',
    'right-overlay',
    'left-overlay',
    'top',
    'bottom',
    'right',
    'left',
] as const;

export type MapPosition = (typeof mapPositions)[number];

export const MIN_MAP_SCALE = 0.01;

function clampMapScale(value: number): number {
    if (!Number.isFinite(value)) {
        return MIN_MAP_SCALE;
    }
    const normalized = Math.abs(value);
    return normalized >= MIN_MAP_SCALE ? normalized : MIN_MAP_SCALE;
}

export function normalizeMapScale(value: unknown, fallback = defaultUiSettings.mapScale): number {
    const numericValue = typeof value === 'number' ? value : parseFloat(String(value));
    if (!Number.isFinite(numericValue) || numericValue <= 0) {
        return Math.max(fallback, MIN_MAP_SCALE);
    }
    return clampMapScale(numericValue);
}

export function validateFooterComponents(parsed: unknown): FooterComponentConfig[] {
    if (!Array.isArray(parsed)) {
        return defaultFooterComponents.map(c => ({ ...c }));
    }
    const validIds = new Set(defaultFooterComponents.map(c => c.id));
    // Plugin-registered components are configurable too, and their ids cannot be
    // known in advance - a plugin may not even be loaded when this runs. The
    // prefix is what `pluginFooterRegistry` registers them under, and it is
    // still a whitelist: anything else is rejected as before.
    const isValidId = (id: string) => validIds.has(id) || id.startsWith('plugin:');
    const seenIds = new Set<string>();
    const result: FooterComponentConfig[] = [];
    for (const item of parsed) {
        if (
            item &&
            typeof item === 'object' &&
            typeof (item as any).id === 'string' &&
            isValidId((item as any).id) &&
            !seenIds.has((item as any).id)
        ) {
            const id = (item as any).id as string;
            seenIds.add(id);
            result.push({
                id,
                visible: typeof (item as any).visible === 'boolean' ? (item as any).visible : true,
                order: typeof (item as any).order === 'number' ? (item as any).order : result.length,
                ...((item as any).alwaysVisible === true ? { alwaysVisible: true } : {}),
            });
        }
    }
    // Add any missing components from defaults
    for (const def of defaultFooterComponents) {
        if (!seenIds.has(def.id)) {
            result.push({ ...def, order: result.length });
        }
    }
    // Normalize order values
    return result.map((c, index) => ({ ...c, order: index }));
}

/**
 * The player's footer buttons, as stored. Anything without a label and a command
 * is dropped: an unlabelled button that sends nothing is not a button, and the
 * editor never writes one.
 */
export function validateFooterButtons(parsed: unknown): FooterButtonConfig[] {
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    const result: FooterButtonConfig[] = [];
    for (const item of parsed) {
        if (!item || typeof item !== 'object') continue;
        const { id, label, command, tone, state, hidden } = item as Record<string, unknown>;
        if (typeof id !== 'string' || !id || seen.has(id)) continue;
        if (typeof label !== 'string' || !label.trim()) continue;
        if (typeof command !== 'string' || !command.trim()) continue;
        seen.add(id);
        result.push({
            id,
            label: label.trim(),
            command: command.trim(),
            tone: tone === 'accent' || tone === 'danger' ? tone : 'neutral',
            state: typeof state === 'string' && state.trim() ? state.trim() : undefined,
            hidden: hidden === true,
            order: result.length,
        });
    }
    return result.map((b, index) => ({ ...b, order: index }));
}

const genericFontFamilyNames = new Set([
    'serif',
    'sans-serif',
    'monospace',
    'cursive',
    'fantasy',
    'system-ui',
]);

function normalizeFontFamilyCandidate(candidate: string): string | undefined {
    const primary = candidate.split(',')[0]?.trim();
    if (!primary) {
        return undefined;
    }
    const withoutQuotes = primary.replace(/^['"]+|['"]+$/g, '').trim();
    if (!withoutQuotes) {
        return undefined;
    }
    if (genericFontFamilyNames.has(withoutQuotes.toLowerCase())) {
        return undefined;
    }
    return withoutQuotes;
}

function extractFontFamilyFromCss(css: string): string | undefined {
    const fontFaceRegex = /@font-face\s*{[\s\S]*?}/gi;
    let match: RegExpExecArray | null;
    while ((match = fontFaceRegex.exec(css))) {
        const block = match[0];
        const familyMatch = /font-family\s*:\s*([^;]+);/i.exec(block);
        if (!familyMatch) {
            continue;
        }
        const normalized = normalizeFontFamilyCandidate(familyMatch[1]);
        if (normalized) {
            return normalized;
        }
    }
    const fallbackMatch = /font-family\s*:\s*([^;]+);/i.exec(css);
    return fallbackMatch ? normalizeFontFamilyCandidate(fallbackMatch[1]) : undefined;
}

export function guessFontFamilyFromUrl(href: string): string | undefined {
    try {
        const url = new URL(href);
        let familyParam: string | null = null;
        url.searchParams.forEach((value, key) => {
            if (!familyParam && key.toLowerCase() === 'family' && value) {
                familyParam = value;
            }
        });
        if (!familyParam) {
            return undefined;
        }
        const familyName = familyParam.split(':')[0]?.trim();
        return familyName ? normalizeFontFamilyCandidate(familyName) : undefined;
    } catch {
        return undefined;
    }
}

export async function guessFontFamilyFromStylesheet(href: string): Promise<string | undefined> {
    if (!/^https?:\/\//i.test(href)) {
        return undefined;
    }
    if (typeof fetch !== 'function') {
        return guessFontFamilyFromUrl(href);
    }
    try {
        const response = await fetch(href, { mode: 'cors' });
        if (!response.ok) {
            return guessFontFamilyFromUrl(href);
        }
        const css = await response.text();
        return extractFontFamilyFromCss(css) ?? guessFontFamilyFromUrl(href);
    } catch {
        return guessFontFamilyFromUrl(href);
    }
}

/** Kondycje element ids and the windows whose background setting they follow. */
const OBJECT_LIST_BACKGROUNDS: [elementId: string, windowId: string][] = [
    ['objects-list', 'objectList'],
    ['objects-list-others', OBJECT_LIST_OTHERS_ID],
];
let objectListBackgroundsSubscribed = false;

/** The Kondycje list's tint while it floats over the output (window manager off). */
const FLOATING_OBJECT_LIST_TINT = 'rgba(0, 0, 0, 0.4)';

/**
 * Paint the Kondycje lists for when they float over the output with the window
 * manager off: the window background set from its settings cog, else the tint.
 * Inside the window manager the list is a window like any other: layout.css
 * clears this and the window's content slot paints its background.
 */
function applyObjectListBackgrounds(): void {
    for (const [elementId, windowId] of OBJECT_LIST_BACKGROUNDS) {
        const el = document.getElementById(elementId);
        const background = getWindowBackground(windowId);
        if (el) el.style.backgroundColor = background === null ? FLOATING_OBJECT_LIST_TINT : windowBackgroundRgba(background);
    }
    if (objectListBackgroundsSubscribed) return;
    objectListBackgroundsSubscribed = true;
    for (const [, windowId] of OBJECT_LIST_BACKGROUNDS) {
        subscribeToWindowSetting(windowId, WINDOW_BACKGROUND_KEY, applyObjectListBackgrounds);
    }
}

const THEME_CLASSES = ['theme-fantasy', 'theme-forest', 'theme-icy', 'theme-gray', 'theme-dark-neutral', 'theme-light-parchment', 'theme-light-silver', 'theme-forged', 'theme-custom-dark'];
/** The custom theme colour whose stylesheet is in the page, if any. */
let appliedCustomThemeColor: string | undefined;
/** The map instance and the settings last pushed into it (see apply). */
let appliedMap: { map: object; key: string } | undefined;

export function apply(settings: UiSettings) {
    const customHref = settings.customFontUrl?.trim();
    const normalizedHref = customHref && /^https?:\/\//i.test(customHref) ? customHref : undefined;
    ensureFontLoaded(settings.fontFamily, normalizedHref);
    setUploadedFontActive(settings.fontFamily === 'uploaded');
    const resolvedFontFamily = resolveOutputFontFamily(settings.fontFamily, selectedFontName(settings));
    const mapScale = normalizeMapScale(settings.mapScale);
    const contentArea = document.getElementById('content-area');
    if (contentArea) {
        contentArea.style.setProperty('--map-size', settings.mapHeight + 'vh');
        contentArea.setAttribute('data-map-position', settings.mapPosition);
    }
    if (document?.body) {
        document.body.dataset.mapPosition = settings.mapPosition;
    }
    // Apply color theme — only when it changed: swapping the classes and the
    // custom theme's stylesheet restyles the whole page, and the settings
    // dialog's live preview lands here on every tick of a colour drag.
    if (document.body) {
        if (settings.colorTheme === 'custom-dark' && !settings.customThemeColor) {
            settings.customThemeColor = generateRandomColor();
            save(settings);
        }
        const wanted = settings.colorTheme && settings.colorTheme !== 'default' ? `theme-${settings.colorTheme}` : null;
        const present = THEME_CLASSES.filter(c => document.body.classList.contains(c));
        const customColor = settings.colorTheme === 'custom-dark' ? settings.customThemeColor : undefined;
        const upToDate = (wanted ? present.length === 1 && present[0] === wanted : present.length === 0)
            && customColor === appliedCustomThemeColor;
        if (!upToDate) {
            removeCustomTheme();
            appliedCustomThemeColor = undefined;
            document.body.classList.remove(...THEME_CLASSES);
            if (customColor) {
                applyCustomTheme(customColor);
                appliedCustomThemeColor = customColor;
            }
            if (wanted) document.body.classList.add(wanted);
        }
    }
    // Set CSS custom properties for font settings (used by chat popup and other components)
    if (document.body) {
        document.body.style.setProperty('--output-font-family', resolvedFontFamily || 'monospace');
        document.body.style.setProperty('--output-font-size', settings.contentFontSize + 'rem');
        // Kondycje's own default size — its window settings cog shows it as
        // the value the window follows until overridden.
        document.body.style.setProperty('--objects-font-size', settings.objectsFontSize + 'rem');
        // Unitless twins: a window with a size of its own divides by these
        // for the scale its fixed-size text multiplies by (windowSettings.ts).
        document.body.style.setProperty('--output-font-size-value', String(settings.contentFontSize));
        document.body.style.setProperty('--objects-font-size-value', String(settings.objectsFontSize));
    }
    const content = document.getElementById('main_text_output_msg_wrapper');
    if (content) {
        if (resolvedFontFamily) {
            content.style.fontFamily = resolvedFontFamily;
        } else {
            content.style.removeProperty('font-family');
        }
        content.style.fontSize = settings.contentFontSize + 'rem';
        content.style.backgroundColor = settings.outputBackground;
        document.body.style.setProperty('--output-bg', settings.outputBackground);
        // Unset: the theme's own text colour (Kuźnia's parchment, the light themes' ink).
        if (settings.outputTextColor) {
            content.style.color = settings.outputTextColor;
        } else {
            content.style.removeProperty('color');
        }
        applyBackdrop(settings.backgroundImage, settings.backgroundImageShade);
        content.style.paddingBottom = settings.outputBottomPadding > 0 ? settings.outputBottomPadding + 'px' : '';
    }
    if (document.body) {
        // Gates the whole phone-footer stylesheet (footerMobile.css). It rides
        // on <body> rather than on #char-state because the location-bind row
        // above the footer is reshaped by the same setting and is not inside it.
        document.body.dataset.mobileFooter = settings.mobileFooterCompact ? '1' : '0';
        // Whether the expander is offered at all; the fold itself is written by
        // setupMobileFooter, which owns `data-footer-expanded`.
        document.body.dataset.footerExpand = settings.mobileFooterExpand;
        // Opt-in: warn/danger chips jump ahead of the configured order (footer.css).
        document.body.dataset.urgentChipsFirst = settings.footerUrgentChipsFirst ? '1' : '0';
        // Per-row footer zoom (footer.css).
        document.body.style.setProperty('--footer-binds-scale', String(settings.footerBindsScale ?? 1));
        document.body.style.setProperty('--footer-status-scale', String(settings.footerStatusScale ?? 1));
    }
    const objectsList = document.getElementById('objects-list');
    if (objectsList) {
        objectsList.style.fontSize = settings.contentFontSize + 'rem';
    }
    // Kondycje and its non-team window look the same.
    applyObjectListBackgrounds();
    for (const objects of [document.getElementById('objects-list'), document.getElementById('objects-list-others')]) {
        if (!objects) continue;
        // --window-font-* is set by the Kondycje window's settings cog when the
        // user overrides the font for that window alone (windowSettings.ts).
        // The fallback must be spelled out: an unset var with no fallback makes
        // the inline declaration invalid, and the element then inherits the
        // proportional UI font instead of the stylesheet's monospace.
        objects.style.fontFamily = `var(--window-font-family, ${resolvedFontFamily || 'monospace'})`;
        objects.style.fontSize = `var(--window-font-size, ${settings.objectsFontSize}rem)`;
    }
    const iframeContainer = document.getElementById('iframe-container') as HTMLElement | null;
    if (iframeContainer) {
        if (settings.mapPosition === 'top-overlay') {
            if (!iframeContainer.style.top) {
                iframeContainer.style.top = '0px';
            }
        } else {
            iframeContainer.style.top = '';
        }
    }
    const splitBottom = document.getElementById('split-bottom');
    if (splitBottom) {
        splitBottom.style.backgroundColor = settings.outputBackground;
        if (settings.outputTextColor) {
            splitBottom.style.color = settings.outputTextColor;
        } else {
            splitBottom.style.removeProperty('color');
        }
        if (settings.splitViewHeight && settings.splitViewHeight >= 60) {
            splitBottom.style.height = settings.splitViewHeight + 'px';
        }
    }
    setSplitPaneEnabled(settings.splitViewEnabled);
    const mainContainer = document.getElementById('main-container') as HTMLElement | null;
    if (mainContainer && settings.mapPosition !== 'top-overlay') {
        mainContainer.style.paddingTop = '';
    }
    const map = document.getElementById('map')
    if (map) {
        map.dispatchEvent(new CustomEvent('resize'));
    }
    // Re-pin after the font/padding changes above — but not while the user is
    // reading the scrollback: saving the split pane's dragged height lands here
    // too, and would yank the top pane to the bottom. Asked of the output, not
    // of the pane: scrolled up with the pane switched off, none is showing.
    if (content && !getOutputHandler()?.isSplitView()) {
        content.scrollTop = content.scrollHeight;
    }
    // The map only hears about map settings that changed: every push redraws
    // it (lens, labels, marker, background), and the settings dialog's live
    // preview lands here on every tick of a colour drag.
    const embedded = getEmbeddedMap();
    const isLayoutManagerEnabled = loadLayoutState().enabled;
    const mapKey = JSON.stringify([
        mapScale, isLayoutManagerEnabled, settings.mapPosition, settings.explorationMode, settings.transparentLabels,
        settings.labelRenderMode, settings.instantMove, settings.highlightCurrentRoom, settings.mapRoomSize, settings.mapLineWidth,
        settings.mapPlayerMarkerStrokeColor, settings.mapPlayerMarkerStrokeAlpha, settings.mapPlayerMarkerFillColor,
        settings.mapPlayerMarkerFillAlpha, settings.mapPlayerMarkerStrokeWidth, settings.mapPlayerMarkerSizeFactor,
        settings.mapPlayerMarkerDashEnabled, settings.mapHighlightStrokeAlpha, settings.mapHighlightFillAlpha,
        settings.mapHighlightStrokeWidth, settings.mapHighlightSizeFactor, settings.mapHighlightDashEnabled,
        settings.mapHighlightShape, settings.mapRoomShape, settings.mapLineColor, settings.mapCurrentRoomColor,
        settings.mapBackgroundColor, settings.pathFindingAlgorithm,
    ]);
    if (embedded && (appliedMap?.map !== embedded || appliedMap.key !== mapKey)) {
        appliedMap = { map: embedded, key: mapKey };
        applyToMap(embedded, settings, mapScale, isLayoutManagerEnabled);
    }
    if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('map-position-change'));
    }
}

function applyToMap(embedded: NonNullable<ReturnType<typeof getEmbeddedMap>>, settings: UiSettings, mapScale: number, isLayoutManagerEnabled: boolean) {
    if (embedded.renderer) {
        embedded.setZoom?.(mapScale);
        embedded.setExplorationMode?.(settings.explorationMode);
        embedded.refresh();
    }
    const mapSettings = embedded.settings;
    if (mapSettings) {
        mapSettings.transparentLabels = settings.transparentLabels;
        mapSettings.labelRenderMode = settings.transparentLabels ? 'data' : settings.labelRenderMode;
        mapSettings.instantMapMove = settings.instantMove;
        mapSettings.highlightCurrentRoom = settings.highlightCurrentRoom;
        mapSettings.roomSize = settings.mapRoomSize;
        mapSettings.lineWidth = settings.mapLineWidth;
        mapSettings.playerMarker.strokeColor = settings.mapPlayerMarkerStrokeColor;
        mapSettings.playerMarker.strokeAlpha = settings.mapPlayerMarkerStrokeAlpha;
        mapSettings.playerMarker.fillColor = settings.mapPlayerMarkerFillColor;
        mapSettings.playerMarker.fillAlpha = settings.mapPlayerMarkerFillAlpha;
        mapSettings.playerMarker.strokeWidth = settings.mapPlayerMarkerStrokeWidth;
        mapSettings.playerMarker.sizeFactor = settings.mapPlayerMarkerSizeFactor;
        mapSettings.playerMarker.dashEnabled = settings.mapPlayerMarkerDashEnabled;
        if (mapSettings.highlight) {
            mapSettings.highlight.strokeAlpha = settings.mapHighlightStrokeAlpha;
            mapSettings.highlight.fillAlpha = settings.mapHighlightFillAlpha;
            mapSettings.highlight.strokeWidth = settings.mapHighlightStrokeWidth;
            mapSettings.highlight.sizeFactor = settings.mapHighlightSizeFactor;
            mapSettings.highlight.dashEnabled = settings.mapHighlightDashEnabled;
            mapSettings.highlight.shape = settings.mapHighlightShape;
        }
        mapSettings.roomShape = settings.mapRoomShape;
        mapSettings.lineColor = settings.mapLineColor;
        mapSettings.currentRoomColor = settings.mapCurrentRoomColor;
        mapSettings.backgroundColor = (settings.mapPosition.includes('overlay') && !isLayoutManagerEnabled)
            ? 'transparent'
            : settings.mapBackgroundColor;
        embedded.renderer?.updateBackground?.();
    }
    const pathFinder = embedded.pathFinder;
    if (pathFinder?.setAlgorithm) {
        pathFinder.setAlgorithm(settings.pathFindingAlgorithm);
    }
    embedded.setTransparentLabels?.(settings.transparentLabels);
    embedded.setLabelRenderMode?.(settings.transparentLabels ? 'data' : settings.labelRenderMode);
    embedded.setInstantMove?.(settings.instantMove);
    embedded.setHighlightCurrentRoom?.(settings.highlightCurrentRoom);
    embedded.refresh();
}

export function load(): UiSettings {
    try {
        // Source the raw values from the concern-scoped accessors (which hold
        // the moved fields) plus the `uiSettings` blob (which keeps stock
        // chrome). The validation below is unchanged — only the source moved.
        // Compose the raw stored values: the uiSettings blob first (stock chrome,
        // plus any not-yet-migrated legacy fields), then the concern-scoped slice
        // keys, which are authoritative for the moved fields. Reading the slices
        // RAW (not default-merged) means an absent slice falls back to a legacy
        // uiSettings blob value here, with defaultUiSettings filling the rest at
        // the return below. defaultUiSettings is applied once, at the end.
        const readSlice = (key: 'shellSettings' | 'renderSettings' | 'mapSettings' | 'behaviorSettings'): Record<string, unknown> =>
            (globalStorage.get(key) as unknown as Record<string, unknown> | undefined) ?? {};
        const chrome = globalStorage.get('uiSettings');
        const parsed: any = {
            ...(chrome ?? {}),
            ...readSlice('shellSettings'),
            ...readSlice('renderSettings'),
            ...readSlice('mapSettings'),
            ...readSlice('behaviorSettings'),
        };
        {
            const mapScale = normalizeMapScale(parsed.mapScale);
            const mapPosition = mapPositions.includes(parsed.mapPosition as MapPosition)
                ? (parsed.mapPosition as MapPosition)
                : defaultUiSettings.mapPosition;
            const transparentLabels = typeof parsed.transparentLabels === 'boolean'
                ? parsed.transparentLabels
                : defaultUiSettings.transparentLabels;
            const labelRenderMode = parsed.labelRenderMode === 'image' || parsed.labelRenderMode === 'data' || parsed.labelRenderMode === 'none'
                ? parsed.labelRenderMode
                : defaultUiSettings.labelRenderMode;
            const effectiveLabelRenderMode = transparentLabels ? 'data' : labelRenderMode;
            const xtermPalette = parsed.xtermPalette === 'proper' ? 'proper' : defaultUiSettings.xtermPalette;
            const footerMode = typeof parsed.footerMode === 'number' ? parsed.footerMode : defaultUiSettings.footerMode;
            const explorationMode = !!parsed.explorationMode;
            const fightTitleIcon = typeof parsed.fightTitleIcon === 'boolean' ? parsed.fightTitleIcon : defaultUiSettings.fightTitleIcon;
            const hapticFeedback = typeof parsed.hapticFeedback === 'boolean' ? parsed.hapticFeedback : defaultUiSettings.hapticFeedback;
            const instantMove = typeof parsed.instantMove === 'boolean' ? parsed.instantMove : defaultUiSettings.instantMove;
            const highlightCurrentRoom = typeof parsed.highlightCurrentRoom === 'boolean'
                ? parsed.highlightCurrentRoom
                : defaultUiSettings.highlightCurrentRoom;
            const outputBackground = typeof parsed.outputBackground === 'string'
                && /^#[0-9a-f]{6}$/i.test(parsed.outputBackground.trim())
                    ? parsed.outputBackground.trim()
                    : defaultUiSettings.outputBackground;
            const outputTextColor = typeof parsed.outputTextColor === 'string'
                && /^#[0-9a-f]{6}$/i.test(parsed.outputTextColor.trim())
                    ? parsed.outputTextColor.trim()
                    : undefined;
            const backgroundImage = (['theme', 'none', 'uploaded'].includes(parsed.backgroundImage))
                ? parsed.backgroundImage as BackgroundImage
                : defaultUiSettings.backgroundImage;
            const backgroundImageShade = typeof parsed.backgroundImageShade === 'number'
                ? Math.min(90, Math.max(0, Math.round(parsed.backgroundImageShade)))
                : defaultUiSettings.backgroundImageShade;
            const fontFamily = isUiFontSelection(parsed.fontFamily)
                ? parsed.fontFamily
                : defaultUiSettings.fontFamily;
            const customFontUrl = typeof parsed.customFontUrl === 'string'
                ? parsed.customFontUrl.trim()
                : defaultUiSettings.customFontUrl;
            const normalizedCustomFontUrl = /^https?:\/\//i.test(customFontUrl)
                ? customFontUrl
                : defaultUiSettings.customFontUrl;
            const customFontFamily = typeof parsed.customFontFamily === 'string'
                ? parsed.customFontFamily.trim()
                : defaultUiSettings.customFontFamily;
            const systemFontFamily = typeof parsed.systemFontFamily === 'string'
                ? parsed.systemFontFamily.trim()
                : defaultUiSettings.systemFontFamily;
            const uploadedFontFamily = typeof parsed.uploadedFontFamily === 'string'
                ? parsed.uploadedFontFamily.trim()
                : defaultUiSettings.uploadedFontFamily;
            const clearInputOnSend = typeof parsed.clearInputOnSend === 'boolean'
                ? parsed.clearInputOnSend
                : defaultUiSettings.clearInputOnSend;
            const autoLowercaseCommands = typeof parsed.autoLowercaseCommands === 'boolean'
                ? parsed.autoLowercaseCommands
                : defaultUiSettings.autoLowercaseCommands;
            const customBeepSoundKey = typeof parsed.customBeepSoundKey === 'string'
                ? parsed.customBeepSoundKey || undefined
                : defaultUiSettings.customBeepSoundKey;
            const soundCategories: SoundCategories = {};
            if (parsed?.soundCategories && typeof parsed.soundCategories === 'object') {
                ALL_SOUND_CATEGORIES.forEach(cat => {
                    const val = (parsed.soundCategories as any)[cat];
                    if (val === null) {
                        soundCategories[cat] = null;
                    } else if (typeof val === 'string' && val) {
                        soundCategories[cat] = val;
                    }
                });
            }
            const mapRoomSize = typeof parsed.mapRoomSize === 'number' && parsed.mapRoomSize > 0
                ? parsed.mapRoomSize
                : defaultUiSettings.mapRoomSize;
            const mapLineWidth = typeof parsed.mapLineWidth === 'number' && parsed.mapLineWidth > 0
                ? parsed.mapLineWidth
                : defaultUiSettings.mapLineWidth;
            const mapPlayerMarkerStrokeColor = typeof parsed.mapPlayerMarkerStrokeColor === 'string'
                ? parsed.mapPlayerMarkerStrokeColor
                : defaultUiSettings.mapPlayerMarkerStrokeColor;
            const mapPlayerMarkerStrokeAlpha = typeof parsed.mapPlayerMarkerStrokeAlpha === 'number'
                ? parsed.mapPlayerMarkerStrokeAlpha
                : defaultUiSettings.mapPlayerMarkerStrokeAlpha;
            const mapPlayerMarkerFillColor = typeof parsed.mapPlayerMarkerFillColor === 'string'
                ? parsed.mapPlayerMarkerFillColor
                : defaultUiSettings.mapPlayerMarkerFillColor;
            const mapPlayerMarkerFillAlpha = typeof parsed.mapPlayerMarkerFillAlpha === 'number'
                ? parsed.mapPlayerMarkerFillAlpha
                : defaultUiSettings.mapPlayerMarkerFillAlpha;
            const mapPlayerMarkerStrokeWidth = typeof parsed.mapPlayerMarkerStrokeWidth === 'number'
                ? parsed.mapPlayerMarkerStrokeWidth
                : defaultUiSettings.mapPlayerMarkerStrokeWidth;
            const mapPlayerMarkerSizeFactor = typeof parsed.mapPlayerMarkerSizeFactor === 'number'
                ? parsed.mapPlayerMarkerSizeFactor
                : defaultUiSettings.mapPlayerMarkerSizeFactor;
            const mapPlayerMarkerDashEnabled = typeof parsed.mapPlayerMarkerDashEnabled === 'boolean'
                ? parsed.mapPlayerMarkerDashEnabled
                : defaultUiSettings.mapPlayerMarkerDashEnabled;
            const mapHighlightStrokeAlpha = typeof parsed.mapHighlightStrokeAlpha === 'number'
                ? parsed.mapHighlightStrokeAlpha
                : defaultUiSettings.mapHighlightStrokeAlpha;
            const mapHighlightFillAlpha = typeof parsed.mapHighlightFillAlpha === 'number'
                ? parsed.mapHighlightFillAlpha
                : defaultUiSettings.mapHighlightFillAlpha;
            const mapHighlightStrokeWidth = typeof parsed.mapHighlightStrokeWidth === 'number'
                ? parsed.mapHighlightStrokeWidth
                : defaultUiSettings.mapHighlightStrokeWidth;
            const mapHighlightSizeFactor = typeof parsed.mapHighlightSizeFactor === 'number'
                ? parsed.mapHighlightSizeFactor
                : defaultUiSettings.mapHighlightSizeFactor;
            const mapHighlightDashEnabled = typeof parsed.mapHighlightDashEnabled === 'boolean'
                ? parsed.mapHighlightDashEnabled
                : defaultUiSettings.mapHighlightDashEnabled;
            const mapHighlightShape = (parsed.mapHighlightShape === 'match' || parsed.mapHighlightShape === 'rectangle' || parsed.mapHighlightShape === 'circle' || parsed.mapHighlightShape === 'roundedRectangle')
                ? parsed.mapHighlightShape as MapHighlightShape
                : defaultUiSettings.mapHighlightShape;
            const mapRoomShape = (parsed.mapRoomShape === 'rectangle' || parsed.mapRoomShape === 'circle' || parsed.mapRoomShape === 'roundedRectangle')
                ? parsed.mapRoomShape as MapRoomShape
                : defaultUiSettings.mapRoomShape;
            const pathFindingAlgorithm = (parsed.pathFindingAlgorithm === 'dijkstra' || parsed.pathFindingAlgorithm === 'astar')
                ? parsed.pathFindingAlgorithm as PathFindingAlgorithm
                : defaultUiSettings.pathFindingAlgorithm;
            const objectContextMenuCommands = Array.isArray(parsed.objectContextMenuCommands)
                ? parsed.objectContextMenuCommands.filter((c: unknown) => typeof c === 'string')
                : defaultUiSettings.objectContextMenuCommands;
            const footerComponents = validateFooterComponents(parsed.footerComponents);
            const footerButtons = validateFooterButtons(parsed.footerButtons);
            const keepMultibindsVisible = typeof parsed.keepMultibindsVisible === 'boolean'
                ? parsed.keepMultibindsVisible
                : defaultUiSettings.keepMultibindsVisible;
            // Unset (or unknown) leaves each UI on its own footer layout.
            const footerLayout = FOOTER_PRESET_IDS.includes(parsed.footerLayout) || parsed.footerLayout === 'custom'
                ? (parsed.footerLayout as FooterLayoutChoice)
                : undefined;
            const footerCustomLayout = sanitizeFooterLayout(parsed.footerCustomLayout) ?? undefined;
            const footerCustomBase = FOOTER_PRESET_IDS.includes(parsed.footerCustomBase) ? (parsed.footerCustomBase as FooterPresetId) : undefined;
            // Kept as stored: the footer pulls each value into range as it applies it.
            const footerLayoutTweaks = parsed.footerLayoutTweaks && typeof parsed.footerLayoutTweaks === 'object' && !Array.isArray(parsed.footerLayoutTweaks)
                ? (parsed.footerLayoutTweaks as FooterLayoutTweakSet)
                : undefined;
            const footerUrgentChipsFirst = typeof parsed.footerUrgentChipsFirst === 'boolean'
                ? parsed.footerUrgentChipsFirst
                : defaultUiSettings.footerUrgentChipsFirst;
            const footerScale = (value: unknown, fallback: number) =>
                typeof value === 'number' && Number.isFinite(value) ? Math.min(2, Math.max(0.8, value)) : fallback;
            const footerBindsScale = footerScale(parsed.footerBindsScale, defaultUiSettings.footerBindsScale);
            const footerStatusScale = footerScale(parsed.footerStatusScale, defaultUiSettings.footerStatusScale);
            const mobileFooterCompact = typeof parsed.mobileFooterCompact === 'boolean'
                ? parsed.mobileFooterCompact
                : defaultUiSettings.mobileFooterCompact;
            const mobileFooterExpand = parsed.mobileFooterExpand === 'expanded' || parsed.mobileFooterExpand === 'collapsed'
                ? parsed.mobileFooterExpand
                : defaultUiSettings.mobileFooterExpand;
            const multibindKeyHints = parsed.multibindKeyHints === 'always' || parsed.multibindKeyHints === 'never'
                ? parsed.multibindKeyHints
                : defaultUiSettings.multibindKeyHints;
            const drinkableAsFunctionalBind = typeof parsed.drinkableAsFunctionalBind === 'boolean'
                ? parsed.drinkableAsFunctionalBind
                : defaultUiSettings.drinkableAsFunctionalBind;
            const gateAsFunctionalBind = typeof parsed.gateAsFunctionalBind === 'boolean'
                ? parsed.gateAsFunctionalBind
                : defaultUiSettings.gateAsFunctionalBind;
            const dismountOnRefusedRide = typeof parsed.dismountOnRefusedRide === 'boolean'
                ? parsed.dismountOnRefusedRide
                : defaultUiSettings.dismountOnRefusedRide;
            const carriageRouteBinds = typeof parsed.carriageRouteBinds === 'boolean'
                ? parsed.carriageRouteBinds
                : defaultUiSettings.carriageRouteBinds;
            const pushOnlyWhenHidden = typeof parsed.pushOnlyWhenHidden === 'boolean'
                ? parsed.pushOnlyWhenHidden
                : defaultUiSettings.pushOnlyWhenHidden;
            const crowdContribute = typeof parsed.crowdContribute === 'boolean'
                ? parsed.crowdContribute
                : defaultUiSettings.crowdContribute;
            const wakeLock = typeof parsed.wakeLock === 'boolean'
                ? parsed.wakeLock
                : defaultUiSettings.wakeLock;
            const inGameUpdateNotice = typeof parsed.inGameUpdateNotice === 'boolean'
                ? parsed.inGameUpdateNotice
                : defaultUiSettings.inGameUpdateNotice;
            const toasts = normalizeToastSettings(parsed);
            const commandEcho = typeof parsed.commandEcho === 'boolean'
                ? parsed.commandEcho
                : defaultUiSettings.commandEcho;
            const showTimestamps = typeof parsed.showTimestamps === 'boolean'
                ? parsed.showTimestamps
                : defaultUiSettings.showTimestamps;
            const outputBottomPadding = typeof parsed.outputBottomPadding === 'number' && parsed.outputBottomPadding >= 0
                ? parsed.outputBottomPadding
                : defaultUiSettings.outputBottomPadding;
            const outputMaxElements = typeof parsed.outputMaxElements === 'number' && parsed.outputMaxElements >= 100
                ? Math.floor(parsed.outputMaxElements)
                : defaultUiSettings.outputMaxElements;
            const pingInterval = typeof parsed.pingInterval === 'number' && parsed.pingInterval >= 0
                ? Math.floor(parsed.pingInterval)
                : defaultUiSettings.pingInterval;
            const colorTheme = (['default', 'fantasy', 'forest', 'icy', 'gray', 'dark-neutral', 'light-parchment', 'light-silver', 'forged', 'custom-dark'].includes(parsed.colorTheme))
                ? parsed.colorTheme as ColorTheme
                : defaultUiSettings.colorTheme;
            const customThemeColor = (typeof parsed.customThemeColor === 'string' && /^#[0-9a-f]{6}$/i.test(parsed.customThemeColor))
                ? parsed.customThemeColor
                : undefined;
            const splitViewEnabled = typeof parsed.splitViewEnabled === 'boolean'
                ? parsed.splitViewEnabled
                : defaultUiSettings.splitViewEnabled;
            const splitViewHeight = typeof parsed.splitViewHeight === 'number' && parsed.splitViewHeight >= 60
                ? parsed.splitViewHeight
                : undefined;
            const ttsNumber = (value: unknown, min: number, max: number, fallback: number) =>
                typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
            return {
                ...defaultUiSettings,
                ...parsed,
                ...normalizeFunctionalBindPresentation(parsed),
                mapScale,
                mapPosition,
                emojiLabels: !!parsed.emojiLabels,
                xtermPalette,
                footerMode,
                footerLayout,
                footerLayoutTweaks,
                footerCustomLayout,
                footerCustomBase,
                explorationMode,
                fightTitleIcon,
                hapticFeedback,
                instantMove,
                highlightCurrentRoom,
                transparentLabels,
                labelRenderMode: effectiveLabelRenderMode,
                outputBackground,
                outputTextColor,
                backgroundImage,
                backgroundImageShade,
                clearInputOnSend,
                fontFamily,
                customFontUrl: normalizedCustomFontUrl,
                customFontFamily,
                systemFontFamily,
                uploadedFontFamily,
                autoLowercaseCommands,
                customBeepSoundKey,
                soundCategories,
                mapRoomSize,
                mapLineWidth,
                mapPlayerMarkerStrokeColor,
                mapPlayerMarkerStrokeAlpha,
                mapPlayerMarkerFillColor,
                mapPlayerMarkerFillAlpha,
                mapPlayerMarkerStrokeWidth,
                mapPlayerMarkerSizeFactor,
                mapPlayerMarkerDashEnabled,
                mapHighlightStrokeAlpha,
                mapHighlightFillAlpha,
                mapHighlightStrokeWidth,
                mapHighlightSizeFactor,
                mapHighlightDashEnabled,
                mapHighlightShape,
                mapRoomShape,
                pathFindingAlgorithm,
                objectContextMenuCommands,
                footerComponents,
                footerButtons,
                keepMultibindsVisible,
                footerUrgentChipsFirst,
                footerBindsScale,
                footerStatusScale,
                mobileFooterCompact,
                mobileFooterExpand,
                multibindKeyHints,
                drinkableAsFunctionalBind,
                gateAsFunctionalBind,
                dismountOnRefusedRide,
                carriageRouteBinds,
                pushOnlyWhenHidden,
                crowdContribute,
                wakeLock,
                inGameUpdateNotice,
                ...toasts,
                commandEcho,
                showTimestamps,
                outputBottomPadding,
                outputMaxElements,
                pingInterval,
                splitViewEnabled,
                splitViewHeight,
                colorTheme,
                customThemeColor,
                ttsEnabled: typeof parsed.ttsEnabled === 'boolean' ? parsed.ttsEnabled : defaultUiSettings.ttsEnabled,
                ttsVoice: typeof parsed.ttsVoice === 'string' ? parsed.ttsVoice : defaultUiSettings.ttsVoice,
                ttsRate: ttsNumber(parsed.ttsRate, 0.5, 2, defaultUiSettings.ttsRate),
                ttsPitch: ttsNumber(parsed.ttsPitch, 0, 2, defaultUiSettings.ttsPitch),
                ttsVolume: ttsNumber(parsed.ttsVolume, 0, 1, defaultUiSettings.ttsVolume),
                ttsInterrupt: typeof parsed.ttsInterrupt === 'boolean' ? parsed.ttsInterrupt : defaultUiSettings.ttsInterrupt,
            };
        }
    } catch {
        // ignore malformed data
    }
    return { ...defaultUiSettings };
}

export function save(settings: UiSettings) {
    // Fan out the unified settings object to the concern-scoped keys; stock
    // chrome stays in the `uiSettings` key. Each accessor.set() only writes the
    // fields it owns, so slices never clobber one another.
    setShellSettings(settings);
    setRenderSettings(settings);
    setMapSettings(settings);
    setBehaviorSettings(settings);
    const source = settings as unknown as Record<string, unknown>;
    const chrome: Record<string, unknown> = {};
    for (const key of chromeSettingsKeys) {
        if (key in source) {
            chrome[key] = source[key];
        }
    }
    globalStorage.set('uiSettings', chrome as never);
}
