import { vi } from 'vitest';
import { readdirSync, readFileSync } from 'fs';
import { join, resolve } from 'path';
import initUserTriggers, {
    BUILT_IN_MACRO_TYPES,
    isMacroType,
    LINELESS_MACRO_TYPES,
  GMCP_EVENT_CATEGORY,
  SUPPORTED_EVENTS,
  evaluateCondition,
  interpolateMatch,
  interpolateMatchGroups,
  triggerMsgTypes,
  type TriggerCondition,
  type UserTrigger,
} from '@client/scripts/userTriggers';
import Triggers from '@client/Triggers';
import { AnsiAwareBuffer } from '@client/ansi/FormatState';
import { characterStorage, globalStorage } from '@modules/core/storage';
import { sendPush } from '@modules/push/pushClient';

vi.mock('@modules/push/pushClient', () => ({
  sendPush: vi.fn().mockResolvedValue({ ok: true, delivered: 1 }),
}));

const mockedSendPush = vi.mocked(sendPush);

class FakeClient {
  Triggers = new Triggers(({} as unknown) as any);
  /** Minimal event bus, so event triggers can be exercised too. */
  handlers = new Map<string, ((payload?: unknown) => void)[]>();
  sendEvent = jest.fn((type: string, payload?: unknown) => {
    [...(this.handlers.get(type) ?? [])].forEach(h => h(payload));
  });
  on = (event: string, handler: (payload?: unknown) => void) => {
    this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler]);
  };
  off = (event: string, handler: (payload?: unknown) => void) => {
    this.handlers.set(event, (this.handlers.get(event) ?? []).filter(h => h !== handler));
  };
  sendCommand = jest.fn();
  FunctionalBind = {
    set: jest.fn(),
    clear: jest.fn(),
  } as any;
}

describe('userTriggers', () => {
  afterEach(() => {
    localStorage.clear();
  });

  test('macros modify match only', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'uppercase' }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), '');
    expect(result?.text).toBe('bar FOO baz');
  });

  test('uppercase does not break colors', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'color', color: '#ff0000' }, { type: 'uppercase' }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), '');

    // Check text content
    expect(result?.text).toBe('bar FOO baz');

    // Check that FOO is colored (has foreground color applied)
    const segments = result?.getSegments() ?? [];
    const fooSegment = segments.find(seg => seg.text.includes('FOO'));
    expect(fooSegment).toBeDefined();
    expect(fooSegment?.state?.foreground).toBeDefined();
  });

  test('color applies background alone or together with foreground', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [
      { pattern: 'foo', macros: [{ type: 'color', background: '#800000' }] },
      { pattern: 'baz', macros: [{ type: 'color', color: '#ffff00', background: '#000080' }] },
    ];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), '');
    const segments = result?.getSegments() ?? [];

    const foo = segments.find(seg => seg.text === 'foo');
    expect(foo?.state?.background).toEqual({ space: 'hex', color: '#800000' });
    expect(foo?.state?.foreground).toBeUndefined();

    const baz = segments.find(seg => seg.text === 'baz');
    expect(baz?.state?.background).toEqual({ space: 'hex', color: '#000080' });
    expect(baz?.state?.foreground).toEqual({ space: 'hex', color: '#ffff00' });
  });

  test('replace uses pattern match', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'replace', to: 'bar' }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('foo foo'), '');
    // Only the first match is replaced
    expect(result?.text).toBe('bar foo');
  });

  test('beep plays sound', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'beep' }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('foo'), '');
    expect(result?.text).toBe('foo');
    expect(client.sendEvent).toHaveBeenCalledWith('sound:play', { key: 'beep' });
  });

  test('command sends command', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'command', command: 'bar' }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('foo'), '');
    expect(result?.text).toBe('foo');
    expect(client.sendCommand).toHaveBeenCalledWith('bar');
  });

  test('notify emits notify event with system flag for given message', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'notify', message: 'hello' }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('foo'), '');
    expect(result?.text).toBe('foo');
    expect(client.sendEvent).toHaveBeenCalledWith('notify', expect.objectContaining({ text: 'hello', system: true }));
  });

  test('notify carries its title, level, time and button into the toast', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'atakuje (\\w+)', macros: [{
      type: 'notify', message: 'Atak: $1', notifyTitle: 'Walka', notifyLevel: 'error',
      notifySeconds: 0, notifySystem: false, label: 'Uciekaj', command: 'zabij $1',
    }] }];
    globalStorage.set('triggers', list);
    client.Triggers.parseLine(new AnsiAwareBuffer('Ork atakuje ciebie'), '');
    expect(client.sendEvent).toHaveBeenCalledWith('notify', expect.objectContaining({
      text: 'Atak: ciebie',
      title: 'Walka',
      level: 'error',
      sticky: true,
      system: false,
      source: 'trigger',
      actions: [expect.objectContaining({ label: 'Uciekaj', command: 'zabij ciebie' })],
    }));
  });

  test('notify falls back to matched text when message is empty', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'notify' }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), '');
    expect(result?.text).toBe('bar foo baz');
    expect(client.sendEvent).toHaveBeenCalledWith('notify', expect.objectContaining({ text: 'foo', system: true }));
  });

  test('push sends the given message to paired devices', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'push', message: 'hello' }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('foo'), '');

    // The line itself must be untouched — push is a side effect, not a filter.
    expect(result?.text).toBe('foo');
    expect(mockedSendPush).toHaveBeenCalledWith(
      { title: 'Arkadia', body: 'hello' },
      { bypassCooldown: undefined },
    );
  });

  test('push falls back to the matched text when no message is given', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'push' }] }];
    globalStorage.set('triggers', list);
    client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), '');

    expect(mockedSendPush).toHaveBeenCalledWith(
      { title: 'Arkadia', body: 'foo' },
      { bypassCooldown: undefined },
    );
  });

  test('push passes the cooldown bypass through', () => {
    // Without this the alert can be swallowed by an unrelated hp alert that
    // happened to fire moments earlier, which reads as the macro not working.
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [
      { pattern: 'foo', macros: [{ type: 'push', message: 'urgent', bypassCooldown: true }] },
    ];
    globalStorage.set('triggers', list);
    client.Triggers.parseLine(new AnsiAwareBuffer('foo'), '');

    expect(mockedSendPush).toHaveBeenCalledWith(
      { title: 'Arkadia', body: 'urgent' },
      { bypassCooldown: true },
    );
  });

  test('speak reads the matched text when no message is given', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    globalStorage.set('triggers', [{ pattern: 'foo', macros: [{ type: 'speak' }] }]);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), '');

    expect(client.sendEvent).toHaveBeenCalledWith('tts:speak', { text: 'foo' });
    expect(result?.text).toBe('bar foo baz');
  });

  test('echo prints its message with the match filled in, leaving the line alone', () => {
    const client = new FakeClient();
    const println = jest.fn();
    (client as any).println = println;
    initUserTriggers((client as unknown) as any);
    globalStorage.set('triggers', [{
      pattern: 'Atakuje cie (\\w+)',
      macros: [{ type: 'echo', message: '>> atak: $1' }],
    }]);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('Atakuje cie troll'), '');

    expect(println).toHaveBeenCalledWith('>> atak: troll');
    expect(result?.text).toBe('Atakuje cie troll');
  });

  test('echo colours its line when given a colour, and prints nothing without a message', () => {
    const client = new FakeClient();
    const println = jest.fn();
    (client as any).println = println;
    initUserTriggers((client as unknown) as any);
    globalStorage.set('triggers', [{
      pattern: 'foo',
      macros: [{ type: 'echo' }, { type: 'echo', message: 'uwaga', color: '#ff0000' }],
    }]);
    client.Triggers.parseLine(new AnsiAwareBuffer('foo'), '');

    expect(println).toHaveBeenCalledTimes(1);
    const printed = println.mock.calls[0][0] as AnsiAwareBuffer;
    expect(printed.text).toBe('uwaga');
    expect(printed.getSegments()[0].state?.foreground).toBeDefined();
  });

  test('echo on an event trigger interpolates args', () => {
    const client = new FakeClient();
    const println = jest.fn();
    (client as any).println = println;
    initUserTriggers((client as unknown) as any);
    globalStorage.set('triggers', [
      { type: 'event', event: 'enemy.attack', macros: [{ type: 'echo', message: 'Atakuje {attacker}' }] },
    ]);
    client.sendEvent('enemy.attack', { attacker: 'troll' });

    expect(println).toHaveBeenCalledWith('Atakuje troll');
  });

  test('speak fills capture groups into its message', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    globalStorage.set('triggers', [{
      pattern: 'Atakuje cie (?<who>\\w+) (\\w+)',
      macros: [{ type: 'speak', message: 'Atak: {who}, {2}, {9}' }],
    }]);
    client.Triggers.parseLine(new AnsiAwareBuffer('Atakuje cie wielki troll'), '');

    expect(client.sendEvent).toHaveBeenCalledWith('tts:speak', { text: 'Atak: wielki, troll, {9}' });
  });

  test('speak on an event trigger interpolates args and needs a message', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    globalStorage.set('triggers', [
      { type: 'event', event: 'enemy.attack', macros: [{ type: 'speak', message: 'Atakuje {attacker}' }] },
      { type: 'event', event: 'enemy.attack', macros: [{ type: 'speak' }] },
    ]);
    client.sendEvent('enemy.attack', { attacker: 'Zbojca' });

    const speaks = client.sendEvent.mock.calls.filter(([type]) => type === 'tts:speak');
    expect(speaks).toEqual([['tts:speak', { text: 'Atakuje Zbojca' }]]);
  });

  test('interpolateMatchGroups leaves unmatched groups standing', () => {
    const match = 'ab'.match(/(a)(x)?(?<rest>b)/)!;
    expect(interpolateMatchGroups('{0}|{1}|{2}|{rest}|{nope}', match)).toBe('ab|a|{2}|b|{nope}');
  });

  test('event macros fill {name} placeholders from the payload', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{
      type: 'event',
      event: 'enemy.attack',
      macros: [{ type: 'push', message: 'Atakuje cie {attacker}!' }],
    }];
    globalStorage.set('triggers', list);
    client.sendEvent('enemy.attack', { attacker: 'Zbojca' });

    expect(mockedSendPush).toHaveBeenCalledWith(
      { title: 'Arkadia', body: 'Atakuje cie Zbojca!' },
      { bypassCooldown: undefined },
    );
  });

  test('gmcp event triggers fire on the package event with its fields as placeholders', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{
      type: 'event',
      event: 'gmcp.char.state',
      macros: [{ type: 'command', command: 'powiedz hp {hp}' }],
    }];
    globalStorage.set('triggers', list);
    client.sendEvent('gmcp.room.info', { num: 1 });
    expect(client.sendCommand).not.toHaveBeenCalled();

    client.sendEvent('gmcp.char.state', { hp: 3 });
    expect(client.sendCommand).toHaveBeenCalledWith('powiedz hp 3');
  });

  test('a null payload is a reset, not the event', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    globalStorage.set('triggers', [
      { type: 'event', event: 'breakItem', macros: [{ type: 'command', command: 'napraw {command}' }] },
      { type: 'event', event: 'lampTimer:null', macros: [{ type: 'command', command: 'zapal lampe' }] },
    ]);

    client.sendEvent('breakItem', null);
    client.sendEvent('lampTimer', 42);
    expect(client.sendCommand).not.toHaveBeenCalled();

    client.sendEvent('breakItem', { text: 'Miecz peka!', command: 'miecz' });
    client.sendEvent('lampTimer', null);
    expect(client.sendCommand.mock.calls).toEqual([['napraw miecz'], ['zapal lampe']]);
  });

  test('a value suffix compares the declared payload field', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    globalStorage.set('triggers', [
      { type: 'event', event: 'fishing.state:biting', macros: [{ type: 'command', command: 'zatnij' }] },
      { type: 'event', event: 'clock.daylightChange:sunset', macros: [{ type: 'command', command: 'zapal lampe {domain}' }] },
    ]);

    client.sendEvent('fishing.state', { state: 'fishing', castTimestamp: 1 });
    client.sendEvent('clock.daylightChange', { domain: 'Empire', type: 'sunrise' });
    expect(client.sendCommand).not.toHaveBeenCalled();

    client.sendEvent('fishing.state', { state: 'biting', castTimestamp: 1 });
    client.sendEvent('clock.daylightChange', { domain: 'Empire', type: 'sunset' });
    expect(client.sendCommand.mock.calls).toEqual([['zatnij'], ['zapal lampe Empire']]);
  });

  test('conditions gate event macros', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{
      type: 'event',
      event: 'gmcp.char.state',
      conditions: [{ arg: 'hp', op: 'lte', value: '2' }],
      macros: [{ type: 'command', command: 'uciekaj' }],
    }];
    globalStorage.set('triggers', list);

    client.sendEvent('gmcp.char.state', { hp: 5 });
    client.sendEvent('gmcp.char.state', { mana: 1 });
    expect(client.sendCommand).not.toHaveBeenCalled();

    client.sendEvent('gmcp.char.state', { hp: 2 });
    expect(client.sendCommand).toHaveBeenCalledWith('uciekaj');
  });

  describe('evaluateCondition', () => {
    const cond = (arg: string, op: TriggerCondition['op'], value: string) => ({ arg, op, value });

    test('numeric comparisons', () => {
      expect(evaluateCondition(cond('hp', 'gt', '3'), { hp: 4 })).toBe(true);
      expect(evaluateCondition(cond('hp', 'gt', '4'), { hp: 4 })).toBe(false);
      expect(evaluateCondition(cond('hp', 'gte', '4'), { hp: 4 })).toBe(true);
      expect(evaluateCondition(cond('hp', 'lt', '4'), { hp: 4 })).toBe(false);
      expect(evaluateCondition(cond('hp', 'lte', '4'), { hp: 4 })).toBe(true);
      expect(evaluateCondition(cond('hp', 'eq', '4.0'), { hp: 4 })).toBe(true);
      expect(evaluateCondition(cond('hp', 'gt', 'abc'), { hp: 4 })).toBe(false);
    });

    test('text equality ignores case; like takes a regex', () => {
      expect(evaluateCondition(cond('attacker', 'eq', 'zbojca'), { attacker: 'Zbojca' })).toBe(true);
      expect(evaluateCondition(cond('attacker', 'neq', 'zbojca'), { attacker: 'Zbojca' })).toBe(false);
      expect(evaluateCondition(cond('attacker', 'like', '^zb'), { attacker: 'Zbojca' })).toBe(true);
      expect(evaluateCondition(cond('attacker', 'notLike', 'ork'), { attacker: 'Zbojca' })).toBe(true);
      expect(evaluateCondition(cond('attacker', 'like', '('), { attacker: 'Zbojca' })).toBe(false);
      expect(evaluateCondition(cond('attacker', 'notLike', '('), { attacker: 'Zbojca' })).toBe(false);
    });

    test('booleans compare as true/false', () => {
      expect(evaluateCondition(cond('unread', 'eq', 'true'), { unread: true })).toBe(true);
      expect(evaluateCondition(cond('unread', 'neq', 'true'), { unread: false })).toBe(true);
    });

    test('a missing field fails every operator, neq included', () => {
      expect(evaluateCondition(cond('hp', 'neq', '10'), { mana: 3 })).toBe(false);
      expect(evaluateCondition(cond('hp', 'notLike', 'x'), { mana: 3 })).toBe(false);
    });

    test('a bare payload is exposed as value', () => {
      expect(evaluateCondition(cond('value', 'lt', '5'), 3)).toBe(true);
    });
  });

  test('every gmcp event is a gmcp.* id without a value suffix', () => {
    const gmcpEvents = SUPPORTED_EVENTS.filter(e => e.category === GMCP_EVENT_CATEGORY);
    expect(gmcpEvents.length).toBeGreaterThan(0);
    for (const e of gmcpEvents) {
      expect(e.id).toMatch(/^gmcp\.[a-z_.]+$/);
    }
  });

  test('an unknown placeholder is left visible rather than blanked', () => {
    // A literal {nonsense} arriving on the phone tells the player their
    // reference is wrong; an empty string would look like a misfire.
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{
      type: 'event',
      event: 'enemy.attack',
      macros: [{ type: 'push', message: 'Kto: {nonsense}' }],
    }];
    globalStorage.set('triggers', list);
    client.sendEvent('enemy.attack', { attacker: 'Zbojca' });

    expect(mockedSendPush).toHaveBeenCalledWith(
      { title: 'Arkadia', body: 'Kto: {nonsense}' },
      { bypassCooldown: undefined },
    );
  });

  test('a non-object payload is exposed as {value}', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{
      type: 'event',
      event: 'moveModeChanged',
      macros: [{ type: 'command', command: 'echo {value}' }],
    }];
    globalStorage.set('triggers', list);
    client.sendEvent('moveModeChanged', 12);

    expect(client.sendCommand).toHaveBeenCalledWith('echo 12');
  });

  test('a retired per-tick timer id runs on its one-shot replacement', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    globalStorage.set('triggers', [{
      type: 'event',
      event: 'coverTimer',
      macros: [{ type: 'command', command: 'zaslon' }],
    }] as UserTrigger[]);

    client.sendEvent('coverTimer', 4.9);
    client.sendEvent('coverTimer', 4.8);
    expect(client.sendCommand).not.toHaveBeenCalled();

    client.sendEvent('cover.ready');
    expect(client.sendCommand).toHaveBeenCalledTimes(1);
  });

  test('color applies text styles to match', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'color', bold: true, underline: true }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), '');

    const segments = result?.getSegments() ?? [];
    const fooSegment = segments.find(seg => seg.text === 'foo');
    expect(fooSegment?.state?.bold).toBe(true);
    expect(fooSegment?.state?.underline).toBe(true);
    expect(fooSegment?.state?.italic).toBeUndefined();
    expect(segments.find(seg => seg.text === 'bar ')?.state?.bold).toBeUndefined();
  });

  test('color styles keep styles set by an earlier action', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'color', italic: true }, { type: 'color', color: '#ff0000', bold: true }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), '');

    const fooSegment = (result?.getSegments() ?? []).find(seg => seg.text === 'foo');
    expect(fooSegment?.state?.italic).toBe(true);
    expect(fooSegment?.state?.bold).toBe(true);
    expect(fooSegment?.state?.foreground).toBeDefined();
  });

  test('slowBlink applies slow blink to match', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'slowBlink' }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), '');

    expect(result?.text).toBe('bar foo baz');

    const segments = result?.getSegments() ?? [];
    const fooSegment = segments.find(seg => seg.text === 'foo');
    expect(fooSegment).toBeDefined();
    expect(fooSegment?.state?.slowBlink).toBe(true);
  });

  test('rapidBlink applies rapid blink to match', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'rapidBlink' }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), '');

    expect(result?.text).toBe('bar foo baz');

    const segments = result?.getSegments() ?? [];
    const fooSegment = segments.find(seg => seg.text === 'foo');
    expect(fooSegment).toBeDefined();
    expect(fooSegment?.state?.rapidBlink).toBe(true);
  });

  test('slowBlink preserves existing color', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{ pattern: 'foo', macros: [{ type: 'color', color: '#ff0000' }, { type: 'slowBlink' }] }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), '');

    expect(result?.text).toBe('bar foo baz');

    const segments = result?.getSegments() ?? [];
    const fooSegment = segments.find(seg => seg.text === 'foo');
    expect(fooSegment).toBeDefined();
    expect(fooSegment?.state?.foreground).toBeDefined();
    expect(fooSegment?.state?.slowBlink).toBe(true);
  });

  test('functionalBind sets functional bind with label and command', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{
      pattern: 'foo',
      macros: [{ type: 'functionalBind', label: 'Attack', command: 'zabij cel' }]
    }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('foo'), '');

    expect(result?.text).toBe('foo');
    expect(client.FunctionalBind.set).toHaveBeenCalledWith('Attack', expect.any(Function));

    // Test that the callback executes the correct command
    const callback = client.FunctionalBind.set.mock.calls[0][1];
    callback();
    expect(client.sendCommand).toHaveBeenCalledWith('zabij cel');
  });

  test('gmcpMsgType filters trigger to matching type only', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{
      pattern: 'foo',
      gmcpMsgType: 'combat.avatar',
      macros: [{ type: 'uppercase' }]
    }];
    globalStorage.set('triggers', list);

    // Should NOT apply when type doesn't match
    const result1 = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), 'comm');
    expect(result1?.text).toBe('bar foo baz');

    // Should apply when type matches
    const result2 = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), 'combat.avatar');
    expect(result2?.text).toBe('bar FOO baz');
  });

  test('gmcpMsgType list runs the trigger on any of its types', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    globalStorage.set('triggers', [{
      pattern: 'tarcze',
      gmcpMsgType: ['living.long', 'object.long'],
      macros: [{ type: 'uppercase' }]
    }]);

    const line = 'Ma na sobie dluga trojkatna tarcze.';
    expect(client.Triggers.parseLine(new AnsiAwareBuffer(line), 'living.long')?.text).toBe('Ma na sobie dluga trojkatna TARCZE.');
    expect(client.Triggers.parseLine(new AnsiAwareBuffer(line), 'object.long')?.text).toBe('Ma na sobie dluga trojkatna TARCZE.');
    expect(client.Triggers.parseLine(new AnsiAwareBuffer(line), 'comm')?.text).toBe(line);
  });

  test('triggerMsgTypes reads a single type, a list and none alike', () => {
    expect(triggerMsgTypes({ gmcpMsgType: 'comm' })).toEqual(['comm']);
    expect(triggerMsgTypes({ gmcpMsgType: ['comm', 'emotes'] })).toEqual(['comm', 'emotes']);
    expect(triggerMsgTypes({ gmcpMsgType: [] })).toEqual([]);
    expect(triggerMsgTypes({})).toEqual([]);
  });

  test('trigger without gmcpMsgType matches all types', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{
      pattern: 'foo',
      macros: [{ type: 'uppercase' }]
    }];
    globalStorage.set('triggers', list);

    const result1 = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), 'comm');
    expect(result1?.text).toBe('bar FOO baz');

    const result2 = client.Triggers.parseLine(new AnsiAwareBuffer('bar foo baz'), 'combat.avatar');
    expect(result2?.text).toBe('bar FOO baz');
  });

  test('functionalBind does nothing if label or command is missing', () => {
    const client = new FakeClient();
    initUserTriggers((client as unknown) as any);
    const list: UserTrigger[] = [{
      pattern: 'foo',
      macros: [{ type: 'functionalBind', label: 'Attack' }]
    }];
    globalStorage.set('triggers', list);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('foo'), '');

    expect(result?.text).toBe('foo');
    expect(client.FunctionalBind.set).not.toHaveBeenCalled();
  });

  describe('automation scope', () => {
    const upper = (extra: Partial<UserTrigger>): UserTrigger => ({ pattern: 'foo', macros: [{ type: 'uppercase' }], ...extra });
    const parse = (client: FakeClient) => client.Triggers.parseLine(new AnsiAwareBuffer('foo'), '')?.text;

    test('a switched off trigger does not fire', () => {
      const client = new FakeClient();
      initUserTriggers((client as unknown) as any);
      globalStorage.set('triggers', [upper({ enabled: false })]);
      expect(parse(client)).toBe('foo');
    });

    test('follows its group being switched off and on', () => {
      const client = new FakeClient();
      initUserTriggers((client as unknown) as any);
      globalStorage.set('triggers', [upper({ group: 'g' })]);
      expect(parse(client)).toBe('FOO');

      globalStorage.set('automationGroups', [{ id: 'g', name: 'Walka', enabled: false }]);
      expect(parse(client)).toBe('foo');

      globalStorage.set('automationGroups', [{ id: 'g', name: 'Walka' }]);
      expect(parse(client)).toBe('FOO');
    });

    test('event triggers follow the character they are limited to', () => {
      characterStorage.setCharacter('Arel');
      const client = new FakeClient();
      initUserTriggers((client as unknown) as any);
      globalStorage.set('triggers', [{
        type: 'event',
        event: 'kill',
        characters: ['Morwen'],
        macros: [{ type: 'command', command: 'wez monety' }],
      }]);

      client.sendEvent('kill', {});
      expect(client.sendCommand).not.toHaveBeenCalled();

      characterStorage.setCharacter('Morwen');
      client.sendEvent('kill', {});
      expect(client.sendCommand).toHaveBeenCalledWith('wez monety');
    });
  });

  describe('match placeholders in pattern trigger actions', () => {
    test('interpolateMatch fills $N and {N}, empty for a missing $ group', () => {
      const match = 'Goblin atakuje cie'.match(/^(\w+) atakuje (cie)/)!;
      expect(interpolateMatch('zabij $1 ($0)', match)).toBe('zabij Goblin (Goblin atakuje cie)');
      expect(interpolateMatch('{1} -> {2}', match)).toBe('Goblin -> cie');
      expect(interpolateMatch('x$5y', match)).toBe('xy');
    });

    test('command, notify and bind get the match filled in', () => {
      const client = new FakeClient();
      initUserTriggers((client as unknown) as any);
      globalStorage.set('triggers', [{
        pattern: '^(\\w+) atakuje cie',
        macros: [
          { type: 'command', command: 'zabij $1' },
          { type: 'notify', message: '$1 cie atakuje!' },
          { type: 'functionalBind', label: 'bij $1', command: 'zabij $1' },
        ],
      }]);
      client.Triggers.parseLine(new AnsiAwareBuffer('Goblin atakuje cie!'), '');
      expect(client.sendCommand).toHaveBeenCalledWith('zabij Goblin');
      expect(client.sendEvent).toHaveBeenCalledWith('notify', expect.objectContaining({ text: 'Goblin cie atakuje!', system: true }));
      expect(client.FunctionalBind.set).toHaveBeenCalledWith('bij Goblin', expect.any(Function));
    });
  });
});

describe('userTriggers on a line earlier triggers rewrote', () => {
  afterEach(() => {
    localStorage.clear();
  });

  const setup = (list: UserTrigger[]) => {
    const client = new FakeClient();
    // Registered first, so it runs first: prefixes the line, as the combat counters do.
    client.Triggers.registerTrigger(/atakuje/, line => line.prefix('[1/6] '));
    initUserTriggers((client as unknown) as any);
    globalStorage.set('triggers', list);
    return client;
  };

  test('colors the matched text, not the same offsets of the prefixed line', () => {
    const client = setup([{ pattern: 'troll', macros: [{ type: 'color', color: '#ff0000' }] }]);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('Ogromny troll atakuje cie'), '');
    expect(result?.text).toBe('[1/6] Ogromny troll atakuje cie');
    const colored = result?.getSegments().filter(seg => seg.state?.foreground).map(seg => seg.text);
    expect(colored).toEqual(['troll']);
  });

  test('global flag colors every match in place', () => {
    const client = setup([{ pattern: 'troll', flags: 'g', macros: [{ type: 'uppercase' }] }]);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('troll atakuje trolla'), '');
    expect(result?.text).toBe('[1/6] TROLL atakuje TROLLa');
  });

  test('replace and wrap act on the matched text', () => {
    const client = setup([{ pattern: 'troll', macros: [
      { type: 'replace', to: 'ork' },
      { type: 'wrap', wrapPrefix: '<', wrapSuffix: '>' },
    ] }]);
    const result = client.Triggers.parseLine(new AnsiAwareBuffer('troll atakuje'), '');
    expect(result?.text).toBe('[1/6] <ork> atakuje');
  });
});

describe('macro types', () => {
    it('accepts built-in and plugin macro types, rejects anything else', () => {
        for (const type of BUILT_IN_MACRO_TYPES) expect(isMacroType(type)).toBe(true);
        expect(isMacroType('plugin:my-plugin:flash')).toBe(true);
        expect(isMacroType('explode')).toBe(false);
        expect(isMacroType('')).toBe(false);
    });

    it('lists only built-in types as lineless', () => {
        for (const type of LINELESS_MACRO_TYPES) expect(BUILT_IN_MACRO_TYPES).toContain(type);
    });
});

/**
 * Every event the client raises is either offered in the event-trigger picker
 * (`SUPPORTED_EVENTS`) or listed here as internal, so a new game event cannot
 * be forgotten: this test fails until someone decides which it is.
 *
 * Internal means plumbing (popups, map rendering, sync, playback, requests
 * between modules), a per-tick or repeating state an offered one-shot stands
 * in for, or a command sent by the UI. For a per-tick event, add a one-shot to
 * offer instead (`lamp.warning` next to `lampTimer`, `team.leader` next to
 * `isTeamLeader`).
 */
describe('event-trigger coverage', () => {
  const REPO_ROOT = resolve(__dirname, '../../..');

  const INTERNAL_PATTERNS = [/\.popup\.(open|toggle|closed)$/, /^request[A-Z]/];

  const INTERNAL_EVENTS = new Set([
    // client and socket plumbing
    'buffer-sent', 'output-sent', 'flushLines', 'line-start', 'message', 'printLine', 'command', 'sendCommand',
    'commandInput.fill', 'socket.incoming', 'socket.outgoing', 'socket.sent', 'telnet.echo', 'gmcp', 'ping',
    'pingHistory', 'proxy.clockOffset', 'proxy.session', 'error', 'open', 'close', 'reset', 'player.objectNum',
    'parsedNums', 'parsedObjects', 'contentWidth', 'lineTrace.enable', 'lineTrace.entry', 'automation.runScript',
    'plugin:loaded', 'plugin:error', 'plugin:destroyed', 'pluginButtonMacroStateChanged', 'pluginButtonMacrosChanged',
    'pluginLocationNote.changed', 'pluginTriggerMacrosChanged', 'helperBind', 'helperHotkey',
    // sound, speech, notifications, layout
    'playSound', 'sound:category', 'sound:muted', 'sound:play', 'tts:speak', 'tts:stop', 'notify', 'notify.dismiss',
    'layout.toggleLock', 'layoutManagerStateChanged', 'widgets.edit', 'desktopButtonsSettings', 'mobileButtonsSettings',
    'mobileButtonsResetPosition', 'multibinds', 'executeFunctionalBind', 'functionalBindState', 'highlights',
    'compassRose.box',
    // object list
    'objectList.pipActiveChanged', 'objectList.showCoverTimer', 'objectList.showOrderTimer',
    'objectList.showWeaponState', 'objectList.showZaskTimer', 'objectList.togglePip', 'objectListDemo.setQueue',
    'objectListViewMode', 'objects.linkdead',
    // map and walking
    'map.centerOn', 'map.setLocation', 'mapAlwaysShowNote', 'mapCarriageBlocks', 'mapDataChanged', 'mapHighlights',
    'mapLabelVisibility', 'mapLocationLabel', 'mapLostRooms', 'mapMove', 'mapParkedCarriages', 'mapPath',
    'mapPositionLost', 'mapReady', 'mapShowAreaExitLabels', 'mapShowCarriageBlocks', 'mapShowGrid',
    'mapShowTransportStops', 'mapTransportHops', 'renderMapLocation', 'refreshPositionWhenAble', 'visitedRooms.added',
    'moveModeChanged', 'stepBack', 'followSpecialExit', 'routePlanned', 'leadTo', 'leadToByInternalId',
    'leadToWithTransport', 'clearLeadTo', 'switchLeadMode', 'locationNote.changed', 'locationNote.edit',
    'locationNote.open', 'shortcuts.addWithRoom', 'tripPlanner.addStop', 'tripPlanner.leadTo', 'walker.faster',
    'walker.resume', 'walker.setDelay', 'walker.slower', 'walker.stop', 'walker.update', 'pauserStart', 'pauserEnd',
    // transport and carriages (one-shots offered: transport.*)
    'transport.target', 'transportArrival', 'transportDeparture', 'transportRoute', 'transportTimer', 'transportDebug',
    'transportDebug.toggle', 'transportTimesDebug', 'transportTimesDebug.request', 'transportTimesDebug.resetLeg',
    'carriageBlocks.changed', 'carriageModeChanged', 'carriageRoute', 'carriageRouteStep', 'carriages.remove',
    'carriages.request', 'carriages.updated',
    // combat plumbing (offered: kill, combatState, stunStart, weapon_state...)
    'addToAttackQueue', 'removeFromAttackQueue', 'clearAttackQueue', 'attackQueueChange', 'attackMode',
    'ateamFightingWithNoWeapon', 'combat.cleared', 'combat.gag', 'combat.newMessage', 'combat.settingsChanged',
    'combatTimer', 'cover.event', 'cover.state', 'coverTimer', 'zaskTimer', 'orderTimer', 'maneuverAttempted',
    'releaseGuard', 'teamLeaderTargetAvatar', 'teamLeaderTargetNoAvatar', 'teamPanelStatus', 'isTeamLeader',
    // per-tick or repeating state an offered one-shot stands in for
    'spellEffects', 'packageStatus', 'worldDestructionTimer', 'clock.update', 'clock.parsedTime',
    'clock.setTime', 'clock.mismatch', 'clock.domain.active', 'clock.sunrise', 'clock.sunset', 'sunTracker.updated',
    'chat.newMessage', 'chat.cleared',
    // fishing commands sent by the fishing window (offered: fishing.state)
    'fishing.cast', 'fishing.pull', 'fishing.strike',
    // herbs, inventory and data windows
    'herbApplicationChanged', 'herbCounts', 'herbManagerClose', 'herbManagerOpen', 'containers.listed',
    'inventory.action', 'inventory.failed', 'inventory.inspect', 'inventory.moved', 'inventory.read',
    'inventory.refresh', 'inventory.updated', 'inventory.verify', 'armor.updated', 'loot.cleared', 'loot.ground.open',
    'cechy.enableModifiers', 'cechy.history.updated', 'cechy.read', 'contracts.remove', 'contracts.updated',
    'deposits.updated', 'oswajanie.updated', 'postepy.updated', 'postepy2.updated', 'profession.updated',
    'stat.cleared', 'stat.updated', 'zabici.updated', 'zabici2.updated', 'zlom.snapshotReplaced', 'zlom.updated',
    'npc', 'knowledgeBookReport', 'knowledgeBookReportAction', 'knowledgeDetailsReport', 'knowledgeDetailsUpdated',
    'knowledgeEvents.changed', 'knowledgeHints', 'knowledgeReport', 'knowledgeReportAction',
    'knowledgeReportCurrentLibrary', 'knowledgeTickEvent', 'wiedzaImportBooks', 'wiedzaImportLibraries',
    'wiedzaImportTotalLevels',
    // mail
    'poczta.delete', 'poczta.deleted', 'poczta.fetch', 'poczta.letter.loaded', 'poczta.loaded', 'poczta.read',
    'letterComposer', 'letterComposer.preview', 'letterComposer.submit',
    // sync and recordings
    'firebase.autosync.pending', 'firebase.listener.status', 'firebase.sync.applied', 'firebase.sync.conflict',
    'firebase.sync.error', 'firebase.sync.metadata', 'firebase.sync.pendingPassphrase', 'firebase.sync.uploaded',
    'recording.auto.start', 'recording.auto.stop', 'recording.loaded', 'recording.request', 'recording.request.done',
    'recording.start', 'recording.stop', 'playback.event', 'playback.incomingData', 'playback.index',
    'playback.loop.updated', 'playback.pause', 'playback.resume', 'playback.speed', 'playback.start', 'playback.stop',
    'playback.timer',
  ]);

  /** The keys of `KnownEvents`, plus every literal event name `src/client` raises. */
  function raisedEvents(): Set<string> {
    const events = new Set<string>();
    const source = readFileSync(join(REPO_ROOT, 'src/shared/events/clientEvents.ts'), 'utf8');
    const start = source.indexOf('export interface KnownEvents {');
    const block = source.slice(start, source.indexOf('\n}', start));
    for (const m of block.matchAll(/^ {4}"([^"]+)"\??:/gm)) events.add(m[1]);

    const walk = (dir: string): string[] => readdirSync(dir, { withFileTypes: true }).flatMap(entry =>
      entry.isDirectory() ? walk(join(dir, entry.name)) : /\.tsx?$/.test(entry.name) ? [join(dir, entry.name)] : []);
    for (const file of walk(join(REPO_ROOT, 'src/client'))) {
      for (const m of readFileSync(file, 'utf8').matchAll(/(?:sendEvent|eventBus\.emit)\(\s*["']([^"'`]+)["']/g)) {
        events.add(m[1]);
      }
    }
    return events;
  }

  const offered = new Set(SUPPORTED_EVENTS.map(e => e.id.split(':')[0]));
  const isGmcp = (event: string) => event.startsWith('gmcp.') || event.startsWith('gmcp_msg.');

  it('offers or marks internal every event the client raises', () => {
    const unclassified = [...raisedEvents()].filter(event =>
      !offered.has(event)
      && !isGmcp(event)
      && !INTERNAL_EVENTS.has(event)
      && !INTERNAL_PATTERNS.some(p => p.test(event)));
    expect(unclassified).toEqual([]);
  });

  it('does not mark an offered event internal', () => {
    expect([...INTERNAL_EVENTS].filter(event => offered.has(event))).toEqual([]);
  });

  it('lists no internal event the client no longer raises', () => {
    const raised = raisedEvents();
    expect([...INTERNAL_EVENTS].filter(event => !raised.has(event))).toEqual([]);
  });

  it('gives every value-field event a value suffix', () => {
    expect(SUPPORTED_EVENTS.filter(e => e.valueField && !e.id.includes(':')).map(e => e.id)).toEqual([]);
  });
});
