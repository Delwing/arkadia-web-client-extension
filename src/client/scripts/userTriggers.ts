import Client from "../Client";
import {colorString, createColorFormat} from "@client/Colors.ts";
import {AnsiAwareBuffer, TextRange, DimEasing} from "@client/ansi/FormatState";
import {Trigger} from "../Triggers";
import {executeTriggerMacro} from "@modules/core/pluginTriggerMacroRegistry";
import { globalStorage } from "@modules/core/storage";
import { sendPush } from "@modules/push/pushClient";
import { isAutomationActiveNow, onAutomationScopeChange, setAutomationGroupEnabled, type AutomationMeta } from "@modules/core/automation";
import { runUserScript, type RunOptions } from "./userScripts";
import { controlUserTimer, type TimerControl } from "./userTimerControl";
import type { NotificationLevel } from "@shared/events/clientEvents";

/**
 * The macros the client itself runs. The single source of truth: the editor's
 * labels are a `Record<BuiltInMacroType, ...>`, so a type added here and not
 * there fails to compile instead of silently missing from the list.
 */
export const BUILT_IN_MACRO_TYPES = [
    'uppercase', 'color', 'replace', 'beep', 'mute', 'unmute', 'command', 'slowBlink', 'rapidBlink', 'dim',
    'functionalBind', 'wrap', 'notify', 'push', 'speak', 'echo', 'script', 'group', 'timer',
] as const;

export type BuiltInMacroType = typeof BUILT_IN_MACRO_TYPES[number];

/** A macro a plugin registered, `plugin:<pluginId>:<id>`. */
export type PluginMacroType = `plugin:${string}`;

/**
 * Deliberately not `| string`: an unknown type must be a compile error, not a
 * macro that silently does nothing.
 */
export type MacroType = BuiltInMacroType | PluginMacroType;

const BUILT_IN_MACRO_TYPE_SET: ReadonlySet<string> = new Set(BUILT_IN_MACRO_TYPES);

export function isBuiltInMacroType(type: string): type is BuiltInMacroType {
    return BUILT_IN_MACRO_TYPE_SET.has(type);
}

export function isMacroType(type: string): type is MacroType {
    return isBuiltInMacroType(type) || type.startsWith('plugin:');
}

export interface UserMacro {
    type: MacroType;
    color?: string;  // color: the match's colour; echo: the printed line's, absent = default
    background?: string;  // color only: the match's background, absent = unchanged
    // color only: text styles laid over the match, absent = unchanged
    bold?: boolean;
    italic?: boolean;
    underline?: boolean;
    strikethrough?: boolean;
    to?: string;
    command?: string;  // notify: what the toast's button sends
    soundKey?: string;
    label?: string;  // notify: the toast's button label
    message?: string;  // notify/push/speak/echo text; empty falls back to matched text for pattern triggers (not echo)
    /**
     * push only: send even if another push went out within the rate-limit
     * window. For alerts the player considers important enough that being
     * swallowed by an unrelated hp alert a moment earlier is worse than the
     * extra buzz.
     */
    bypassCooldown?: boolean;
    // Notify options
    /** Bold first line above the message. */
    notifyTitle?: string;
    notifyLevel?: NotificationLevel;
    /** Seconds on screen; 0 = until closed; absent = the default. */
    notifySeconds?: number;
    /** Also a system (OS) notification; absent = yes, as before these options. */
    notifySystem?: boolean;
    pluginConfig?: Record<string, any>;
    /** script: the automation script to run. */
    scriptId?: string;
    /** group: the automation group to switch. */
    groupId?: string;
    /** group: what to do with it; absent flips it. */
    groupState?: 'on' | 'off' | 'toggle';
    /** timer: the automation timer to start or stop. */
    timerId?: string;
    /** timer: absent starts it (from zero, if it was counting). */
    timerState?: TimerControl;
    // Dim effect options
    dimStartOpacity?: number;
    dimEndOpacity?: number;
    dimDuration?: number;
    dimEasing?: DimEasing;
    // Wrap (prefix/suffix) options
    wrapPrefix?: string;
    wrapSuffix?: string;
    wrapScope?: 'match' | 'line';
}

/** The text styles a color action can lay over its match. */
export const TEXT_STYLES = ['bold', 'italic', 'underline', 'strikethrough'] as const;
export type TextStyle = typeof TEXT_STYLES[number];

export type TriggerType = 'pattern' | 'event';

/**
 * Actions that need no line of game text, so they also run on an event, an
 * alias, and a timer. The rest (colour, replace, blink...) edit the line.
 */
export const LINELESS_MACRO_TYPES: ReadonlySet<string> = new Set<BuiltInMacroType>([
    'beep', 'mute', 'unmute', 'command', 'functionalBind', 'notify', 'push', 'speak', 'echo', 'script', 'group', 'timer',
]);

/**
 * echo: a line of its own in the game window, in the macro's colour if it has
 * one. Printed after the line that fired it, as other scripts' messages are.
 */
function echoLine(client: Client, text: string, color?: string): void {
    client.println(color ? colorString(text, createColorFormat(color)) : text);
}

/** What a "run script" action passes on: the groups, and what started it. */
export interface ScriptCall {
    args: string[];
    options: RunOptions;
}

/**
 * The actions that reach beyond the element itself: running a script,
 * switching a group, starting or stopping a timer. Shared by every kind of
 * element. Returns whether it was one of them.
 */
function applyAutomationMacro(client: Client, macro: UserMacro, call: ScriptCall): boolean {
    switch (macro.type) {
        case 'script':
            if (macro.scriptId) void runUserScript(client, macro.scriptId, call.args, call.options);
            return true;
        case 'group':
            if (macro.groupId) {
                const state = macro.groupState === 'on' ? true : macro.groupState === 'off' ? false : 'toggle';
                setAutomationGroupEnabled(macro.groupId, state);
            }
            return true;
        case 'timer':
            if (macro.timerId) controlUserTimer(macro.timerId, macro.timerState ?? 'start');
            return true;
        default:
            return false;
    }
}

export interface UserTrigger extends AutomationMeta {
    type?: TriggerType;  // defaults to 'pattern' for backwards compatibility
    pattern?: string;    // for pattern triggers
    event?: string;      // for event triggers (e.g., 'kill', 'combatState')
    flags?: string;      // for pattern triggers only
    /**
     * Pattern triggers only: the GMCP message types the trigger runs on, absent =
     * every type. A single string is what triggers saved before more than one
     * type could be picked look like; read it through {@link triggerMsgTypes}.
     */
    gmcpMsgType?: string | string[];
    /** Event triggers only: every condition must hold for the macros to run. */
    conditions?: TriggerCondition[];
    macros: UserMacro[];
}

/** The message types a pattern trigger is limited to; empty = every type. */
export function triggerMsgTypes(trigger: Pick<UserTrigger, 'gmcpMsgType'>): string[] {
    const value = trigger.gmcpMsgType;
    if (!value) return [];
    return (Array.isArray(value) ? value : [value]).filter(t => t);
}

export type ConditionOperator = 'eq' | 'neq' | 'like' | 'notLike' | 'gt' | 'gte' | 'lt' | 'lte';

/** Compares one field of an event's payload (see `EventArg`) against a value. */
export interface TriggerCondition {
    arg: string;
    op: ConditionOperator;
    value: string;
}

export type EventArgType = 'number' | 'string' | 'boolean';

export interface ConditionOperatorInfo {
    id: ConditionOperator;
    label: string;
    /** Arg types this operator makes sense for. Untyped args get every operator. */
    types: EventArgType[];
}

export const CONDITION_OPERATORS: ConditionOperatorInfo[] = [
    { id: 'eq', label: 'jest', types: ['number', 'string', 'boolean'] },
    { id: 'neq', label: 'nie jest', types: ['number', 'string', 'boolean'] },
    { id: 'like', label: 'pasuje do (regex)', types: ['string'] },
    { id: 'notLike', label: 'nie pasuje do (regex)', types: ['string'] },
    { id: 'gt', label: '>', types: ['number'] },
    { id: 'gte', label: '>=', types: ['number'] },
    { id: 'lt', label: '<', types: ['number'] },
    { id: 'lte', label: '<=', types: ['number'] },
];

/** One value an event carries, offered to the user as a `{name}` placeholder. */
export interface EventArg {
    name: string;
    label: string;
    /** Decides which condition operators the editor offers for this arg. */
    type?: EventArgType;
}

export interface SupportedEvent {
    id: string;
    label: string;
    category: string;
    /**
     * When the event actually fires, shown under the picker in the editor.
     *
     * Worth writing wherever the label alone leaves it ambiguous — several of
     * these fire on a delay, or only when some other setting is enabled, and a
     * label has no room to say so. Omitted where the label is self-evident.
     */
    description?: string;
    /**
     * Values this event's payload carries. Macro text fields may reference them
     * as `{name}`; see `interpolateEventArgs`. Events without a declared list
     * simply offer no placeholders rather than offering broken ones.
     */
    args?: EventArg[];
    /**
     * For an id with a `:value` suffix whose payload is an object: the payload
     * field the suffix is compared to (`fishing.state:biting` → `state`).
     * Without it the whole payload is compared, as `combatState:true` is.
     */
    valueField?: string;
}

const TRANSPORT_EVENT_ARGS: EventArg[] = [
    { name: 'transport', label: 'Nazwa transportu', type: 'string' },
    { name: 'stop', label: 'Przystanek', type: 'string' },
];

const TRANSPORT_APPROACHING_ARGS: EventArg[] = [
    ...TRANSPORT_EVENT_ARGS,
    { name: 'remaining', label: 'Pozostałe sekundy', type: 'number' },
];

export const SUPPORTED_EVENTS: SupportedEvent[] = [
    // Combat
    { id: 'kill', label: 'Zabicie (ja/drużyna)', category: 'Walka' },
    { id: 'enemyKilled', label: 'Wróg zabity', category: 'Walka' },
    { id: 'allEnemiesKilled', label: 'Wszyscy wrogowie zabici', category: 'Walka' },
    { id: 'combatState:true', label: 'Walka - start', category: 'Walka' },
    { id: 'combatState:false', label: 'Walka - koniec', category: 'Walka' },
    { id: 'enemy.paralyzed', label: 'Wróg ogłuszony', category: 'Walka' },
    { id: 'enemy.paralyzed.end', label: 'Wróg - koniec ogłuszenia', category: 'Walka' },
    { id: 'enemy.broken_defense', label: 'Wróg - złamana obrona', category: 'Walka' },
    {
        id: 'attack',
        label: 'Atak na mnie (każdy)',
        category: 'Walka',
        description:
            'Gdy ktokolwiek cię zaatakuje, niezależnie od gildii. Argument {enemy} mówi, czy atakujący jest z gildii oznaczonej jako wroga.',
        args: [
            { name: 'attacker', label: 'Nazwa atakującego', type: 'string' },
            { name: 'enemy', label: 'Czy z wrogiej gildii', type: 'boolean' },
        ],
    },
    {
        id: 'enemy.attack',
        label: 'Atak wroga (ten z beepem)',
        category: 'Walka',
        description:
            'Dokładnie w tym samym momencie, w którym odzywa się beep: gdy atakuje cię ktoś z gildii oznaczonej jako wroga albo ktokolwiek atakiem specjalnym (np. okrzyk bojowy, „rzuca się na ciebie”).',
        args: [{ name: 'attacker', label: 'Nazwa atakującego', type: 'string' }],
    },
    {
        id: 'enemy.seen',
        label: 'Wróg w zasięgu wzroku',
        category: 'Walka',
        description:
            'Gdy na lokacji pojawi się wróg (osoba oznaczona jako wróg albo z wrogiej gildii) — także gdy to ty wchodzisz tam, gdzie on stoi. '
            + 'Grupa, która pojawi się naraz, to jedno zdarzenie. Czas liczy się osobno dla każdego wroga: żeby nie dostawać '
            + 'sygnału przy każdym kroku pościgu, dodaj warunek, np. {secondsAway} >= 60 — zadziała, gdy wśród nowo widocznych '
            + 'jest ktoś, kogo nie widziałeś od minuty. Pełna lista (obiekty z num, desc, name, guild, secondsAway, firstTime) '
            + 'jest w ctx.event.enemies w skrypcie.',
        args: [
            { name: 'names', label: 'Wrogowie (po przecinku)', type: 'string' },
            { name: 'count', label: 'Liczba wrogów', type: 'number' },
            { name: 'secondsAway', label: 'Sekundy poza zasięgiem wzroku (najdłużej z nich)', type: 'number' },
            { name: 'firstTime', label: 'Ktoś widziany pierwszy raz w tej sesji', type: 'boolean' },
        ],
    },

    {
        id: 'stunStart',
        label: 'Ogłuszenie / oślepienie - start',
        category: 'Walka',
        description: 'Gdy zostaniesz ogłuszony albo oślepiony (także czarem, np. magiczna wichura).',
    },
    {
        id: 'stunEnd',
        label: 'Ogłuszenie / oślepienie - koniec',
        category: 'Walka',
        description: 'Gdy odzyskasz przytomność albo wzrok.',
    },
    {
        id: 'weaponKnockedOff',
        label: 'Broń wytrącona',
        category: 'Walka',
        description: 'Gdy ktoś wytrąci ci broń albo czar zmusi cię do jej wypuszczenia.',
    },
    {
        id: 'weaponKnockedOffNekroTilea',
        label: 'Broń wytrącona (nekromanta z Tilei)',
        category: 'Walka',
    },
    {
        id: 'weapon_state:true',
        label: 'Broń dobyta',
        category: 'Walka',
        description: 'Gdy dobędziesz broni, także gdy klient pozna to po pierwszym twoim ciosie bronią.',
    },
    {
        id: 'weapon_state:false',
        label: 'Broń opuszczona',
        category: 'Walka',
        description: 'Gdy opuścisz broń, zostanie ci wytrącona albo walczysz bez broni. Także przy rozłączeniu.',
    },
    {
        id: 'canWieldAfterKnockOff',
        label: 'Można znów dobyć broni',
        category: 'Walka',
        description: 'Gdy po wytrąceniu broni gra pozwoli jej znów dobyć.',
    },
    {
        id: 'tryingToBlock',
        label: 'Ktoś próbuje mnie zablokować',
        category: 'Walka',
        description: 'Gdy ktoś przymierza się do odcięcia ci drogi ucieczki. Nie działa, gdy linie bloków są ukryte.',
        args: [{ name: 'value', label: 'Kto', type: 'string' }],
    },
    {
        id: 'hasBlocked',
        label: 'Zablokowano mnie',
        category: 'Walka',
        description: 'Gdy ktoś zablokuje ci wyjście. Nie działa, gdy linie bloków są ukryte.',
        args: [{ name: 'value', label: 'Treść', type: 'string' }],
    },
    { id: 'playerDeath', label: 'Śmierć postaci', category: 'Walka', description: 'Na linię „Umierasz.”.' },

    // Character condition. These exist so the built-in alerts can be bound to a
    // `push` macro deliberately — nothing reaches a paired device on its own.
    {
        id: 'hp.low',
        label: 'Niskie życie',
        category: 'Postać',
        description:
            'Gdy kondycja spadnie do progu ustawionego w "Alarm niskiego zdrowia" (Opcje → Ustawienia).',
        args: [
            { name: 'text', label: 'Opis kondycji', type: 'string' },
            { name: 'hp', label: 'Poziom życia (GMCP)', type: 'number' },
        ],
    },
    {
        id: 'hp.full',
        label: 'Pełne życie (3 min bez walki)',
        category: 'Postać',
        description:
            '3 minuty po odzyskaniu pełnego życia, o ile w tym czasie życie nie spadło i nie atakowałeś. '
            + 'Wymaga włączonej opcji "Informacja o pełnym zdrowiu" — bez niej nie zadziała wcale.',
        args: [{ name: 'text', label: 'Treść alertu', type: 'string' }],
    },
    {
        id: 'hp.idleFull',
        label: 'Pełne życie po bezczynności',
        category: 'Postać',
        description:
            'W chwili odzyskania pełnego życia, jeśli przez ostatnie 2 minuty nie wysłałeś żadnej komendy. '
            + 'To zdarzenie do powiadomień "wróciłem, jestem wyleczony".',
        args: [{ name: 'text', label: 'Treść alertu', type: 'string' }],
    },

    {
        id: 'spell.waning',
        label: 'Czar słabnie',
        category: 'Postać',
        description: 'Gdy czar, pod którym jesteś, ostrzega, ile jeszcze potrwa ("efekt działania czaru ... powoli słabnie").',
        args: [
            { name: 'spell', label: 'Nazwa czaru', type: 'string' },
            { name: 'seconds', label: 'Pozostałe sekundy (szacunkowo)', type: 'number' },
        ],
    },
    {
        id: 'spell.ended',
        label: 'Czar się skończył',
        category: 'Postać',
        args: [{ name: 'spell', label: 'Nazwa czaru', type: 'string' }],
    },

    // Equipment
    {
        id: 'breakItem',
        label: 'Sprzęt zniszczony',
        category: 'Sprzęt',
        description: 'Gdy pęknie lub rozpadnie się twoja broń albo zbroja (ta sama chwila, w której pojawia się bind).',
        args: [
            { name: 'text', label: 'Treść linii', type: 'string' },
            { name: 'command', label: 'Komenda z bindu', type: 'string' },
        ],
    },
    { id: 'pipeLit:true', label: 'Fajka zapalona', category: 'Sprzęt' },
    {
        id: 'pipeLit:false',
        label: 'Fajka zgasła',
        category: 'Sprzęt',
        description: 'Gdy fajka wypali się sama albo ją zgasisz.',
    },
    {
        id: 'lamp.warning',
        label: 'Lampa - kończy się olej',
        category: 'Sprzęt',
        description: 'Przy każdym ostrzeżeniu o oleju w lampie: 120, 60, 30 i 10 sekund przed końcem. Jedno z nich wybierzesz warunkiem, np. {seconds} <= 30.',
        args: [{ name: 'seconds', label: 'Pozostałe sekundy', type: 'number' }],
    },
    {
        id: 'lampTimer:null',
        label: 'Lampa zgasła',
        category: 'Sprzęt',
        description: 'Gdy lampa wypali się, zgaśnie w wodzie albo ją zgasisz.',
    },

    // Team
    {
        id: 'teamChange',
        label: 'Zmiana w drużynie',
        category: 'Drużyna',
        description: 'Gdy ktoś dołączy, odejdzie albo zmieni się prowadzący.',
    },
    { id: 'team.leader:true', label: 'Zaczynam prowadzić drużynę', category: 'Drużyna' },
    { id: 'team.leader:false', label: 'Przestaję prowadzić drużynę', category: 'Drużyna' },
    {
        id: 'player.linkdead',
        label: 'Ktoś traci kontakt z rzeczywistością',
        category: 'Drużyna',
        description: 'Na linię „... traci kontakt z rzeczywistością.”. Żeby reagować tylko na drużynę, dodaj warunek {team} jest true.',
        args: [
            { name: 'name', label: 'Imię', type: 'string' },
            { name: 'stayed', label: 'Pozostał w świecie', type: 'boolean' },
            { name: 'team', label: 'Z mojej drużyny', type: 'boolean' },
        ],
    },
    {
        id: 'chat.message',
        label: 'Nowa wiadomość w czacie',
        category: 'Drużyna',
        description: 'Przy każdej wiadomości, która trafia do okna czatu.',
        args: [
            { name: 'text', label: 'Treść', type: 'string' },
            { name: 'team', label: 'Od drużyny', type: 'boolean' },
        ],
    },

    // World
    {
        id: 'enterLocation',
        label: 'Wejście na lokację (mapa)',
        category: 'Świat',
        description: 'Gdy mapa ustawi cię na lokacji, także po przejściu na tę samą.',
        args: [
            { name: 'id', label: 'Numer lokacji na mapie', type: 'number' },
            { name: 'direction', label: 'Kierunek', type: 'string' },
        ],
    },
    {
        id: 'clock.daylightChange:sunrise',
        label: 'Wschód słońca',
        category: 'Świat',
        description: 'Gdy na lokacji zrobi się jasno (według GMCP Room.Time).',
        valueField: 'type',
        args: [{ name: 'domain', label: 'Kalendarz (Empire/Ishtar)', type: 'string' }],
    },
    {
        id: 'clock.daylightChange:sunset',
        label: 'Zachód słońca',
        category: 'Świat',
        description: 'Gdy na lokacji zrobi się ciemno (według GMCP Room.Time).',
        valueField: 'type',
        args: [{ name: 'domain', label: 'Kalendarz (Empire/Ishtar)', type: 'string' }],
    },
    {
        id: 'systemRebirth',
        label: 'Odrodzenie świata',
        category: 'Świat',
        description: 'Gdy gra poda czas ostatniego odrodzenia świata.',
        args: [{ name: 'value', label: 'Czas odrodzenia (sekundy unix)', type: 'number' }],
    },
    {
        id: 'package.expired',
        label: 'Paczka - minął czas',
        category: 'Świat',
        args: [{ name: 'recipient', label: 'Adresat', type: 'string' }],
    },

    // Activities
    {
        id: 'fishing.state:biting',
        label: 'Ryba bierze',
        category: 'Zajęcia',
        valueField: 'state',
    },
    {
        id: 'fishing.state:idle',
        label: 'Koniec łowienia',
        category: 'Zajęcia',
        description: 'Gdy przestaniesz łowić: ryba złowiona, zerwana albo wędka zwinięta.',
        valueField: 'state',
    },
    { id: 'herbs.build.done', label: 'Liczenie ziół - gotowe', category: 'Zajęcia' },
    {
        id: 'herbs.build.failed',
        label: 'Liczenie ziół - błąd',
        category: 'Zajęcia',
        args: [{ name: 'reason', label: 'Powód', type: 'string' }],
    },

    // Connection
    { id: 'client.connect', label: 'Połączenie', category: 'Połączenie' },
    { id: 'client.disconnect', label: 'Rozłączenie', category: 'Połączenie' },
    {
        id: 'player.character',
        label: 'Zalogowanie postaci',
        category: 'Połączenie',
        description: 'Gdy zaczyna się sesja postaci (po zalogowaniu), nie przy każdym Char.Info.',
        args: [{ name: 'value', label: 'Imię postaci', type: 'string' }],
    },

    // Timers. Each fires once per countdown; the per-tick events that drive
    // the on-screen timers are deliberately not offered.
    {
        id: 'zask.ready',
        label: 'Zaskoczenie - można zaskoczyć',
        category: 'Timery',
        description: 'Gdy od przemknięcia na lokację (tryb przemykania lub komenda przemknij) albo od schowania się minie 30 sekund i licznik zaskoczenia zmieni kolor na zielony.',
        args: [{ name: 'seconds', label: 'Sekundy od startu', type: 'number' }],
    },
    {
        id: 'cover.start',
        label: 'Osłona - start odliczania',
        category: 'Timery',
        description: 'W chwili próby zasłony, zastawienia się lub wycofania — rusza 5-sekundowe odliczanie.',
    },
    {
        id: 'cover.ready',
        label: 'Osłona - koniec odliczania',
        category: 'Timery',
        description: 'Gdy 5-sekundowe odliczanie po próbie zasłony dobiegnie końca.',
    },

    // Transport
    { id: 'transport.onBoard:true', label: 'Wsiadam do pojazdu', category: 'Transport' },
    { id: 'transport.onBoard:false', label: 'Wysiadam z pojazdu', category: 'Transport' },
    {
        id: 'transport.stop',
        label: 'Postój (na pokładzie)',
        category: 'Transport',
        description: 'Gdy pojazd, którym jedziesz, zatrzyma się na dowolnym przystanku.',
        args: TRANSPORT_EVENT_ARGS,
    },
    {
        id: 'transport.arrived',
        label: 'Przyjazd (czekając na przystanku)',
        category: 'Transport',
        description: 'Gdy czekasz na przystanku i podjedzie pojazd, do którego można wsiąść (ten sam moment, w którym pojawia się bind wsiadania).',
        args: TRANSPORT_EVENT_ARGS,
    },
    {
        id: 'transport.destination',
        label: 'Postój w celu podróży (dzwonek)',
        category: 'Transport',
        description: 'Gdy pojazd zatrzyma się na przystanku oznaczonym dzwonkiem w oknie trasy transportu.',
        args: TRANSPORT_EVENT_ARGS,
    },
    {
        id: 'transport.approaching',
        label: 'Zbliża się przystanek',
        category: 'Transport',
        description: 'Raz na odcinek, gdy do najbliższego przystanku zostanie mniej niż 10 sekund (licznik transportu robi się czerwony). '
            + 'Tylko dla odcinków ze znanym czasem przejazdu.',
        args: TRANSPORT_APPROACHING_ARGS,
    },
    {
        id: 'transport.approachingDestination',
        label: 'Zbliża się cel podróży (dzwonek)',
        category: 'Transport',
        description: 'Jak "Zbliża się przystanek", ale tylko przed przystankiem oznaczonym dzwonkiem w oknie trasy transportu.',
        args: TRANSPORT_APPROACHING_ARGS,
    },

    // Raw GMCP packages, fired as `gmcp.<package>` for every message the server
    // sends. The editor collapses this category into a single "GMCP" choice
    // with its own package picker (see GMCP_EVENT_CATEGORY).
    {
        id: 'gmcp.char.state',
        label: 'Char.State — stan postaci',
        category: 'GMCP',
        description: 'Przy każdej zmianie stanu postaci (życie, zmęczenie, mana, obciążenie...). Przychodzi bardzo często.',
        args: [
            { name: 'hp', label: 'Życie', type: 'number' },
            { name: 'mana', label: 'Mana', type: 'number' },
            { name: 'fatigue', label: 'Zmęczenie', type: 'number' },
            { name: 'improve', label: 'Postępy', type: 'number' },
            { name: 'form', label: 'Forma', type: 'number' },
            { name: 'intox', label: 'Upojenie', type: 'number' },
            { name: 'headache', label: 'Kac', type: 'number' },
            { name: 'stuffed', label: 'Najedzenie', type: 'number' },
            { name: 'soaked', label: 'Napojenie', type: 'number' },
            { name: 'encumbrance', label: 'Obciążenie', type: 'number' },
            { name: 'panic', label: 'Panika', type: 'number' },
            { name: 'state', label: 'Stan', type: 'string' },
        ],
    },
    {
        id: 'gmcp.char.info',
        label: 'Char.Info — informacje o postaci',
        category: 'GMCP',
        description: 'Po zalogowaniu i przy zmianie danych postaci.',
        args: [
            { name: 'name', label: 'Imię', type: 'string' },
            { name: 'race', label: 'Rasa', type: 'string' },
            { name: 'gender', label: 'Płeć', type: 'string' },
            { name: 'guild_occ', label: 'Gildia zawodowa', type: 'string' },
            { name: 'guild_lay', label: 'Gildia laicka', type: 'string' },
            { name: 'guild_race', label: 'Gildia rasowa', type: 'string' },
            { name: 'guild_rel', label: 'Gildia religijna', type: 'string' },
        ],
    },
    {
        id: 'gmcp.char.options',
        label: 'Char.Options — opcje postaci',
        category: 'GMCP',
        description: 'Po zalogowaniu i przy zmianie opcji. Serwer może wysłać tylko zmienioną opcję.',
    },
    { id: 'gmcp.char.options.info', label: 'Char.Options.Info — dozwolone wartości opcji', category: 'GMCP' },
    { id: 'gmcp.char.colors', label: 'Char.Colors — kolory', category: 'GMCP' },
    {
        id: 'gmcp.room.info',
        label: 'Room.Info — lokacja',
        category: 'GMCP',
        description: 'Przy każdym wejściu na lokację.',
        args: [
            { name: 'num', label: 'Numer lokacji', type: 'number' },
            { name: 'id', label: 'Identyfikator lokacji', type: 'number' },
            { name: 'hash', label: 'Hash lokacji', type: 'string' },
            { name: 'exits', label: 'Wyjścia', type: 'string' },
        ],
    },
    {
        id: 'gmcp.room.time',
        label: 'Room.Time — pora dnia',
        category: 'GMCP',
        args: [
            { name: 'daylight', label: 'Dzień', type: 'boolean' },
            { name: 'season', label: 'Pora roku', type: 'number' },
        ],
    },
    {
        id: 'gmcp.mail.state',
        label: 'Mail.State — poczta',
        category: 'GMCP',
        args: [
            { name: 'unread', label: 'Nieprzeczytane', type: 'boolean' },
            { name: 'unreceived', label: 'Nieodebrane', type: 'boolean' },
            { name: 'unsent', label: 'Niewysłane', type: 'boolean' },
        ],
    },
    {
        id: 'gmcp.objects.nums',
        label: 'Objects.Nums — obiekty wokół',
        category: 'GMCP',
        description: 'Przy każdej zmianie listy obiektów na lokacji.',
    },
    {
        id: 'gmcp.objects.data',
        label: 'Objects.Data — dane obiektów',
        category: 'GMCP',
        description: 'Przy każdej zmianie stanu obiektów wokół (np. w trakcie walki). Przychodzi bardzo często.',
    },
    { id: 'gmcp.core.ping', label: 'Core.Ping — odpowiedź na ping', category: 'GMCP' },
];

/** Category of the raw GMCP entries in `SUPPORTED_EVENTS`. */
export const GMCP_EVENT_CATEGORY = 'GMCP';

/**
 * Event ids that used to be offered and were replaced. The old "Timery" entries
 * bound to the events that redraw the on-screen timers, so their macros ran on
 * every tick (up to ten times a second); each maps to the one-shot that is the
 * closest reading of what the player meant.
 */
export const LEGACY_EVENT_IDS: Readonly<Record<string, string>> = {
    zaskTimer: 'zask.ready',
    coverTimer: 'cover.ready',
    transportTimer: 'transport.stop',
};

export function canonicalEventId(event: string): string {
    return LEGACY_EVENT_IDS[event] ?? event;
}

const STORAGE_KEY = 'triggers';

/**
 * Replace `{0}`, `{1}`… and `{name}` in a pattern trigger's macro text with
 * the regex match's groups. Like `interpolateEventArgs`, a placeholder with no
 * such group — or one that did not participate in the match — is left standing.
 */
export function interpolateMatchGroups(text: string, match: RegExpMatchArray): string {
    if (!text || !text.includes('{')) return text;

    return text.replace(/\{([A-Za-z_][A-Za-z0-9_]*|\d+)\}/g, (whole, name: string) => {
        const value = /^\d+$/.test(name) ? match[Number(name)] : match.groups?.[name];
        return value === undefined ? whole : value;
    });
}

/**
 * The text of a pattern trigger's action with the match filled in: `$0`,
 * `$1`... (as in aliases) and `{1}`, `{name}` (see `interpolateMatchGroups`).
 * A `$` group that does not exist becomes empty, as it does in aliases.
 */
export function interpolateMatch(text: string, match: RegExpMatchArray): string {
    if (!text) return text;
    return interpolateMatchGroups(text.replace(/\$(\d+)/g, (_, n: string) => match[Number(n)] ?? ''), match);
}

function applyMacrosToMatch(
    client: Client,
    line: AnsiAwareBuffer,
    match: RegExpMatchArray,
    macros: UserMacro[],
    label = ''
): void {
    // The match is an offset into the line as the MUD sent it; earlier triggers
    // may have prefixed or rewritten it since, so find those characters now.
    const matchStart = match.index ?? 0;
    let matchRange: TextRange = line.mapOriginalRange([matchStart, matchStart + match[0].length]);

    macros?.forEach(macro => {
        const call: ScriptCall = {
            args: Array.from(match).slice(1).map(g => g ?? ''),
            options: { source: 'trigger', label, line: line.text },
        };
        if (applyAutomationMacro(client, macro, call)) return;
        switch (macro.type) {
            case 'uppercase':
                line.replace(matchRange, line.text.substring(matchRange[0], matchRange[1]).toUpperCase());
                break;
            case 'color':
                if (macro.color) {
                    line.applyFormat(matchRange, createColorFormat(macro.color));
                }
                if (macro.background) {
                    line.applyFormat(matchRange, { background: createColorFormat(macro.background).foreground });
                }
                // Only the styles turned on: an undefined key would clear one already there.
                for (const style of TEXT_STYLES) {
                    if (macro[style]) line.applyFormat(matchRange, { [style]: true });
                }
                break;
            case 'replace':
                const replacement = macro.to || '';
                line.replace(matchRange, replacement);
                matchRange = [matchRange[0], matchRange[0] + replacement.length];
                break;
            case 'beep':
                client.sendEvent("sound:play", {key: macro.soundKey || "beep"});
                break;
            case 'mute':
                client.SoundManager.mute();
                break;
            case 'unmute':
                client.SoundManager.unmute();
                break;
            case 'command':
                if (macro.command) {
                    client.sendCommand(interpolateMatch(macro.command, match));
                }
                break;
            case 'slowBlink':
                line.applyFormat(matchRange, { slowBlink: true });
                break;
            case 'rapidBlink':
                line.applyFormat(matchRange, { rapidBlink: true });
                break;
            case 'dim':
                line.applyFormat(matchRange, {
                    dim: {
                        startOpacity: macro.dimStartOpacity ?? 1,
                        endOpacity: macro.dimEndOpacity ?? 0.3,
                        duration: macro.dimDuration ?? 1000,
                        easing: macro.dimEasing,
                    }
                });
                break;
            case 'wrap': {
                const prefix = macro.wrapPrefix || '';
                const suffix = macro.wrapSuffix || '';
                if (macro.wrapScope === 'line') {
                    if (suffix) line.insert(line.length, suffix);
                    if (prefix) line.insert(0, prefix);
                    matchRange = [matchRange[0] + prefix.length, matchRange[1] + prefix.length];
                } else {
                    if (suffix) line.insert(matchRange[1], suffix);
                    if (prefix) line.insert(matchRange[0], prefix);
                    matchRange = [matchRange[0], matchRange[1] + prefix.length + suffix.length];
                }
                break;
            }
            case 'functionalBind':
                if (macro.command && macro.label) {
                    const command = interpolateMatch(macro.command, match);
                    client.FunctionalBind.set(interpolateMatch(macro.label, match), () => {
                        client.sendCommand(command);
                    });
                }
                break;
            case 'notify': {
                const text = interpolateMatch(macro.message ?? '', match) || line.text.substring(matchRange[0], matchRange[1]);
                notifyFromMacro(client, macro, text, (s) => interpolateMatch(s, match));
                break;
            }
            case 'push': {
                const text = interpolateMatch(macro.message ?? '', match) || line.text.substring(matchRange[0], matchRange[1]);
                // Unlike the automatic hp alert, this is sent whether or not the
                // client is on screen: a trigger the player wrote deliberately
                // should not silently do nothing while they are at the desk.
                void sendPush(
                    { title: 'Arkadia', body: text },
                    { bypassCooldown: macro.bypassCooldown },
                );
                break;
            }
            case 'echo': {
                const text = interpolateMatch(macro.message ?? '', match);
                if (text) echoLine(client, text, macro.color);
                break;
            }
            case 'speak': {
                const text = macro.message
                    ? interpolateMatch(macro.message, match)
                    : line.text.substring(matchRange[0], matchRange[1]);
                if (text.trim()) {
                    client.sendEvent("tts:speak", { text });
                }
                break;
            }
            default:
                // Handle plugin trigger macros
                if (macro.type.startsWith('plugin:')) {
                    executeTriggerMacro(macro.type, {
                        client,
                        line,
                        match,
                        matchRange,
                    }, macro.pluginConfig || {});
                }
                break;
        }
    });
}

/**
 * Replace `{name}` placeholders in a macro's text with values from the event.
 *
 * An unknown or absent placeholder is left standing rather than blanked: a
 * literal `{attacker}` arriving on the phone tells the player their reference
 * is wrong, where an empty string would just look like the event misfired.
 *
 * A payload that is not an object (several events emit a bare string or
 * boolean) exposes that value as `{value}`.
 */
export function interpolateEventArgs(text: string, payload: unknown): string {
    if (!text || !text.includes('{')) return text;

    const source = eventPayloadFields(payload);

    return text.replace(/\{([A-Za-z_][A-Za-z0-9_]*)\}/g, (whole, name: string) => {
        const value = source[name];
        return value === undefined || value === null ? whole : String(value);
    });
}

/** An event's payload as named fields; a bare (non-object) payload is `value`. */
function eventPayloadFields(payload: unknown): Record<string, unknown> {
    return typeof payload === 'object' && payload !== null
        ? (payload as Record<string, unknown>)
        : { value: payload };
}

function asNumber(value: unknown): number | undefined {
    if (typeof value === 'number') return Number.isFinite(value) ? value : undefined;
    if (typeof value !== 'string' || value.trim() === '') return undefined;
    const n = Number(value.trim().replace(',', '.'));
    return Number.isFinite(n) ? n : undefined;
}

/**
 * Whether the event payload satisfies one condition.
 *
 * A field the payload does not carry fails every operator, `neq` included.
 * Several events arrive partial (Char.State only sends what changed), and
 * "hp is not 10" must not fire on every mana update that omits hp.
 *
 * `eq`/`neq` compare numerically when both sides are numbers, otherwise as
 * text ignoring case. `like`/`notLike` take a case-insensitive regex; one that
 * does not compile fails the condition either way.
 */
export function evaluateCondition(condition: TriggerCondition, payload: unknown): boolean {
    const actual = eventPayloadFields(payload)[condition.arg];
    if (actual === undefined || actual === null) return false;

    const expected = condition.value ?? '';
    const actualNumber = asNumber(actual);
    const expectedNumber = asNumber(expected);

    const equals = () =>
        actualNumber !== undefined && expectedNumber !== undefined
            ? actualNumber === expectedNumber
            : String(actual).toLowerCase() === expected.trim().toLowerCase();

    const likes = (): boolean | undefined => {
        try {
            return new RegExp(expected, 'i').test(String(actual));
        } catch {
            return undefined;
        }
    };

    const compare = (fn: (a: number, b: number) => boolean) =>
        actualNumber !== undefined && expectedNumber !== undefined && fn(actualNumber, expectedNumber);

    switch (condition.op) {
        case 'eq': return equals();
        case 'neq': return !equals();
        case 'like': return likes() === true;
        case 'notLike': return likes() === false;
        case 'gt': return compare((a, b) => a > b);
        case 'gte': return compare((a, b) => a >= b);
        case 'lt': return compare((a, b) => a < b);
        case 'lte': return compare((a, b) => a <= b);
        default: return false;
    }
}

/** Raise the toast a `notify` action describes; `fill` resolves its placeholders. */
function notifyFromMacro(client: Client, macro: UserMacro, text: string, fill: (text: string) => string): void {
    const title = macro.notifyTitle ? fill(macro.notifyTitle) : '';
    const label = macro.label ? fill(macro.label) : '';
    const command = macro.command ? fill(macro.command) : '';
    const seconds = macro.notifySeconds;
    client.sendEvent("notify", {
        text,
        title: title || undefined,
        level: macro.notifyLevel,
        source: 'trigger',
        // Keyed by content: a trigger firing in a burst counts up instead of stacking.
        key: `trigger:${title}:${text}`,
        ...(seconds === 0 ? { sticky: true } : seconds ? { time: seconds * 1000 } : {}),
        actions: label && command ? [{ label, command, primary: true }] : undefined,
        system: macro.notifySystem !== false,
    });
}

/**
 * Run one action that needs no line of text (see `LINELESS_MACRO_TYPES`).
 *
 * `interpolate` fills the placeholders of the element that fired it: `{name}`
 * from an event's payload, `$1` from an alias's match. Actions that edit a line
 * are ignored, and so are plugin macros, which need a line to work on.
 */
export function applyLinelessMacro(
    client: Client,
    macro: UserMacro,
    interpolate: (text: string) => string,
    call: ScriptCall = { args: [], options: { source: 'event' } },
): void {
    if (applyAutomationMacro(client, macro, call)) return;
    const command = macro.command && interpolate(macro.command);
    const label = macro.label && interpolate(macro.label);
    const message = macro.message && interpolate(macro.message);

    switch (macro.type) {
        case 'beep':
            client.sendEvent("sound:play", {key: macro.soundKey || "beep"});
            break;
        case 'mute':
            client.SoundManager.mute();
            break;
        case 'unmute':
            client.SoundManager.unmute();
            break;
        case 'command':
            if (command) {
                client.sendCommand(command);
            }
            break;
        case 'functionalBind':
            if (command && label) {
                client.FunctionalBind.set(label, () => {
                    client.sendCommand(command);
                });
            }
            break;
        case 'notify':
            if (message) {
                notifyFromMacro(client, macro, message, interpolate);
            }
            break;
        case 'push':
            // No matched text to fall back on without a line, so a
            // message is required rather than optional.
            if (message) {
                void sendPush(
                    { title: 'Arkadia', body: message },
                    { bypassCooldown: macro.bypassCooldown },
                );
            }
            break;
        case 'echo':
            if (message) echoLine(client, message, macro.color);
            break;
        case 'speak':
            // As with push, nothing to fall back on without a matched line.
            if (message?.trim()) {
                client.sendEvent("tts:speak", { text: message });
            }
            break;
    }
}

function applyEventMacros(
    client: Client,
    macros: UserMacro[],
    payload?: unknown,
    event = ''
): void {
    // Every user-authored text field on an event macro supports {name}
    // placeholders drawn from the event payload.
    const call: ScriptCall = { args: [], options: { source: 'event', label: event, event: payload } };
    macros?.forEach(macro => applyLinelessMacro(client, macro, text => interpolateEventArgs(text, payload), call));
}

type EventHandler = { event: string; handler: (data: unknown) => void };

export default function initUserTriggers(client: Client) {
    let registeredPatternTriggers: Trigger[] = [];
    let registeredEventHandlers: EventHandler[] = [];
    let stored: UserTrigger[] = [];

    const apply = (list: UserTrigger[] = stored) => {
        stored = list;
        // Clean up pattern triggers
        registeredPatternTriggers.forEach(t => client.Triggers.removeTrigger(t));
        registeredPatternTriggers = [];

        // Clean up event handlers
        registeredEventHandlers.forEach(({ event, handler }) => {
            client.off(event as any, handler);
        });
        registeredEventHandlers = [];

        // Only the ones that are on, in a group that is on, for this character.
        list.filter(isAutomationActiveNow).forEach(item => {
            const triggerType = item.type || 'pattern';

            if (triggerType === 'event' && item.event) {
                // Event-based trigger
                const eventId = canonicalEventId(item.event);
                const [eventName, eventValue] = eventId.split(':');
                const valueField = SUPPORTED_EVENTS.find(e => e.id === eventId)?.valueField;

                const handler = (data: unknown) => {
                    if (eventValue !== undefined) {
                        // 'combatState:true' compares the payload, 'fishing.state:biting' one of its fields
                        const actual = valueField && typeof data === 'object' && data !== null
                            ? (data as Record<string, unknown>)[valueField]
                            : data;
                        if (String(actual) !== eventValue) return;
                    } else if (data === null) {
                        // A null payload is a reset ('breakItem' clearing its bind), not the event
                        return;
                    }
                    if (item.conditions?.some(c => c.arg && !evaluateCondition(c, data))) return;
                    applyEventMacros(client, item.macros, data, item.event);
                };

                client.on(eventName as any, handler);
                registeredEventHandlers.push({ event: eventName, handler });
            } else if (item.pattern) {
                // Pattern-based trigger
                const flags = item.flags || '';
                const hasGlobalFlag = flags.includes('g');
                const hasCaseInsensitiveFlag = flags.includes('i');
                const hasMultilineFlag = flags.includes('m');

                // Build regexp flags without 'i' (handled by TriggerOptions) and without 'm' (handled by trigger type)
                const regexpFlags = hasGlobalFlag ? 'g' : '';

                let regexp: RegExp;
                try {
                    regexp = new RegExp(item.pattern, regexpFlags);
                } catch (e) {
                    console.error('Invalid trigger pattern', item.pattern, item.flags, e);
                    return;
                }

                const msgTypes = triggerMsgTypes(item);
                const callback = (line: AnsiAwareBuffer, matches: RegExpMatchArray, type: string) => {
                    if (msgTypes.length && !msgTypes.includes(type)) return line;
                    if (hasGlobalFlag) {
                        // For global flag, find all matches and apply macros to each
                        const globalRegexp = new RegExp(item.pattern!, 'g' + (hasCaseInsensitiveFlag ? 'i' : ''));
                        let match: RegExpExecArray | null;
                        const allMatches: RegExpExecArray[] = [];

                        // Search the text the trigger matched, not the rewritten
                        // line: the offsets are mapped per match when applied.
                        const source = line.trackedOriginal ?? line.text;
                        while ((match = globalRegexp.exec(source)) !== null) {
                            allMatches.push(match);
                            if (match[0].length === 0) {
                                globalRegexp.lastIndex++;
                            }
                        }

                        // Apply in reverse order to preserve indices
                        for (let i = allMatches.length - 1; i >= 0; i--) {
                            applyMacrosToMatch(client, line, allMatches[i], item.macros, item.pattern);
                        }
                    } else {
                        applyMacrosToMatch(client, line, matches, item.macros, item.pattern);
                    }
                    return line;
                };

                const trigger = hasMultilineFlag
                    ? client.Triggers.registerMultilineTrigger(regexp, callback, STORAGE_KEY, { caseInsensitive: hasCaseInsensitiveFlag })
                    : client.Triggers.registerTrigger(regexp, callback, STORAGE_KEY, { caseInsensitive: hasCaseInsensitiveFlag });

                registeredPatternTriggers.push(trigger);
            }
        });
    };

    const initialTriggers = globalStorage.get(STORAGE_KEY);
    if (initialTriggers) apply(Array.isArray(initialTriggers) ? initialTriggers : []);

    globalStorage.onChange(STORAGE_KEY, (newValue) => {
        apply(Array.isArray(newValue) ? newValue : []);
    });
    onAutomationScopeChange(() => apply());
}
