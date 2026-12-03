import { editLifetimeEntry, getLifetimeData, initImproveCounter, mergeLifetimeData } from '@client/scripts/improveCounter';
import { initKillCounter } from '@client/scripts/kill';
import Triggers from '@client/Triggers';
import { colorString, createColorFormat } from '@client/Colors.ts';
import { EventEmitter } from 'events';
import { characterStorage } from '@modules/core/storage';
import { addPendingImproveImports, getPendingImproveImports } from '@modules/data/pendingImproveImport';
import { AnsiAwareBuffer } from '@client/ansi/FormatState';
import eventBus from '@modules/core/eventBus';
import { mergeImproveSessions, mergeLifeCounts } from '@shared/improveProgress';
import { eventNow, runWithEventTime } from '@shared/eventClock';

class FakeClient {
  private emitter = new EventEmitter();
  now = () => eventNow();
  Triggers = new Triggers(({} as unknown) as any);
  TeamManager = { isInTeam: jest.fn() };
  prefix = (line: string, prefix: string) => prefix + line;
  print = jest.fn();
  println = jest.fn();
  port = { postMessage: jest.fn() } as any;

  on(event: string, cb: any) {
    this.emitter.on(event, cb);
    return () => this.off(event, cb);
  }
  off(event: string, cb: any) {
    this.emitter.off(event, cb);
  }
  emit(event: string, detail?: any) {
    this.emitter.emit(event, detail);
  }
  dispatch(event: string, detail: any) {
    this.emit(event, detail);
  }
}

describe('improve counter', () => {
  let client: FakeClient;
  let parse: (line: string) => AnsiAwareBuffer | null;
  let show: () => void;
  let showLifetime: () => void;
  let reset: () => void;
  let aliases: { pattern: RegExp; callback: any }[];

  beforeEach(() => {
    jest.useFakeTimers();
    // Midday, so advancing the clock never crosses midnight and resets "Dzisiaj".
    jest.setSystemTime(new Date(2026, 0, 15, 12, 0, 0));
    localStorage.clear();
    characterStorage.set('object_num','1');
    client = new FakeClient();
    initKillCounter((client as unknown) as any, []);
    characterStorage.set('kill_counter', {} as any);
    characterStorage.set('kill_counter_session', {} as any);
    aliases = [];
    initImproveCounter((client as unknown) as any, aliases);
    parse = (line: string) =>
      Triggers.prototype.parseLine.call(client.Triggers, new AnsiAwareBuffer(line), '');
    // aliases: /postepy(0), /postepy_popup(1), /postepy_reset(2), /postepy2(3), ...
    show = aliases[0].callback;
    reset = aliases[2].callback;
    showLifetime = aliases[3].callback;
    // reset state using alias
    reset();
  });

  test('records state changes, prints notification and table', () => {
    client.dispatch('gmcp.char.state', { improve: 2 });
    parse('Zabiles smoka chaosu.');
    jest.advanceTimersByTime(30000);
    client.dispatch('gmcp.char.state', { improve: 3 });
    const orange = createColorFormat('#ffa500');
    const message = colorString('\tWlasnie wbiles postepy: male (czas:   0:30)', orange);
    expect(client.println).toHaveBeenCalledWith(message);
    show();
    const printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/2\. male/);
    expect(printed).toMatch(/czas   0:30/);
    expect(printed).toMatch(/zabici 1\/1/);
  });

  test('does nothing when level does not change', () => {
    client.dispatch('gmcp.char.state', { improve: 2 });
    client.println.mockClear();
    client.dispatch('gmcp.char.state', { improve: 2 });
    expect(client.println).not.toHaveBeenCalled();
  });

  test('counts initial level above zero as multiple improvements', () => {
    client.dispatch('gmcp.char.state', { improve: 2 });
    showLifetime();
    const printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/- bardzo male/);
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 2 postepow/);
  });

  test('reset event clears entries', () => {
    client.dispatch('gmcp.char.state', { improve: 2 });
    parse('Zabiles smoka chaosu.');
    jest.advanceTimersByTime(30000);
    client.dispatch('gmcp.char.state', { improve: 3 });
    show();
    client.print.mockClear();
    client.dispatch('reset', undefined);
    show();
    const printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/Dzisiaj: 3/);
    expect(printed).not.toMatch(/1\. male/);
  });

  test('lifetime list persists', () => {
    client.dispatch('gmcp.char.state', { improve: 2 });
    parse('Zabiles smoka chaosu.');
    jest.advanceTimersByTime(30000);
    client.dispatch('gmcp.char.state', { improve: 3 });
    showLifetime();
    const printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/\[\s*1]/);
    expect(printed).toMatch(/- male/);
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 3 postepow/);
    client.print.mockClear();
    // reset should not clear lifetime
    reset();
    showLifetime();
    const printed2 = client.print.mock.calls[0][0]?.text;
    expect(printed2).toMatch(/WSZYSTKICH DO TEJ PORY: 3 postepow/);
  });

  test('a game improvement refreshes an open postepy2 window', () => {
    client.dispatch('gmcp.char.state', { improve: 2 });
    // Counters from earlier tests still listen to storage and would emit on
    // this write; the live one ignores its own writes, like the only one in the app
    (characterStorage as any).listeners.delete('improve_counter_lifetime');
    const totals: number[] = [];
    const unsub = eventBus.on('postepy2.updated', () => {
      totals.push(getLifetimeData().reduce((sum, e) => sum + e.count, 0));
    });
    client.dispatch('gmcp.char.state', { improve: 3 });
    unsub();
    expect(totals).toEqual([3]);
  });

  test('manual lifetime aliases modify list', () => {
    const add = aliases.find((a) => a.pattern.source === '\\/postepy2\\+ ([0-9]+)$');
    const remove = aliases.find((a) => a.pattern.source === '\\/postepy2- ([0-9]+)$');
    const removeCount = aliases.find((a) => a.pattern.source === '\\/postepy2- ([0-9]+) ([0-9]+)$');
    expect(add).toBeDefined();
    expect(remove).toBeDefined();
    expect(removeCount).toBeDefined();
    add!.callback('/postepy2+ 2'.match(add!.pattern)!);
    let info = client.println.mock.calls[0][0]?.text;
    expect(info).toMatch(/Dodano 2 postepow/);
    expect(info).toMatch(/lacznie: 2/);
    client.println.mockClear();
    showLifetime();
    let printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/- bardzo male/);
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 2 postepow/);
    client.print.mockClear();
    removeCount!.callback('/postepy2- 1 1'.match(removeCount!.pattern)!);
    info = client.println.mock.calls[0][0]?.text;
    expect(info).toMatch(/Usunieto 1 postepow/);
    expect(info).toMatch(/lacznie: 1/);
    client.println.mockClear();
    showLifetime();
    printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/- nieznaczne/);
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 1 postepow/);
  });

  test('ignores duplicate improvements for same level', () => {
    client.dispatch('gmcp.char.state', { improve: 2 });
    client.dispatch('gmcp.char.state', { improve: 2 });
    client.dispatch('gmcp.char.state', { improve: 3 });
    showLifetime();
    const printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/- male/);
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 3 postepow/);
  });

  test('handles improvement delta', () => {
    client.dispatch('gmcp.char.state', { improve: 2 });
    client.dispatch('gmcp.char.state', { improve: 4 });
    showLifetime();
    const printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/- nieduze/);
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 4 postepow/);
  });

  test('adds initial improvement when not yet recorded', () => {
    characterStorage.set('improve_counter', { level: 0 });
    client.dispatch('gmcp.char.state', { improve: 2 });
    showLifetime();
    const printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/- bardzo male/);
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 2 postepow/);
    client.print.mockClear();
    // duplicate state should not add again
    client.dispatch('gmcp.char.state', { improve: 2 });
    showLifetime();
    const printed2 = client.print.mock.calls[0][0]?.text;
    expect(printed2).toMatch(/WSZYSTKICH DO TEJ PORY: 2 postepow/);
  });

  test('adds missed improvements on login before lifetime loads', () => {
    jest.useFakeTimers();
    const c = new FakeClient();
    initKillCounter((c as unknown) as any, []);
    characterStorage.set('kill_counter', {} as any);
    characterStorage.set('kill_counter_session', {} as any);
    const als: { pattern: RegExp; callback: any }[] = [];
    characterStorage.remove('object_num');
    characterStorage.set('improve_counter', { level: 2, lastObjNum: 1 });
    initImproveCounter((c as unknown) as any, als);
    c.dispatch('gmcp.char.state', { improve: 4 });
    const showLife = als.find((a) => a.pattern.source === '\\/postepy2$')!.callback;
    showLife();
    const printed = c.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/- bardzo male/);
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 2 postepow/);
    expect(c.println).not.toHaveBeenCalled();
  });

  test('counts improvement without object number', () => {
    client.dispatch('gmcp.char.state', { improve: 1 });
    show();
    let printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/Dzisiaj: 1/);
    client.print.mockClear();
    showLifetime();
    printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 1 postepow/);
  });

  test('counts offline improvements and new gains after login', () => {
    characterStorage.set('improve_counter', { level: 2, lastObjNum: 1 });
    characterStorage.set('improve_counter_lifetime', { entries: [{ date: '1970/1/1', count: 2 }] });
    client.dispatch('gmcp.char.state', { improve: 4 });
    showLifetime();
    let printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 4 postepow/);
    client.print.mockClear();
    client.dispatch('gmcp.char.state', { improve: 5 });
    client.dispatch('gmcp.char.state', { improve: 6 });
    showLifetime();
    printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 6 postepow/);
  });

  test('accumulates improvements across sessions with object numbers', () => {
    characterStorage.set('improve_counter', { level: 3, lastObjNum: 1 });
    characterStorage.set('improve_counter_lifetime', { entries: [{ date: '1970/1/1', count: 3 }] });
    characterStorage.set('object_num','2');
    client.dispatch('gmcp.char.state', { improve: 6 });
    showLifetime();
    const printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 9 postepow/);
  });

  test('does not record false improvement when switching characters without reload', () => {
    // Character A logs in and plays
    characterStorage.setCharacter('charA');
    characterStorage.set('object_num', '1');
    client.dispatch('gmcp.char.state', { improve: 2 });
    client.println.mockClear();
    client.print.mockClear();

    // Simulate character switch: storage scope changes, triggering onChange
    characterStorage.setCharacter('charB');
    // The reset event fires (from Client.ts when object_num changes)
    client.dispatch('reset', undefined);
    characterStorage.set('object_num', '99');

    // Character B logs in with level 0
    client.dispatch('gmcp.char.state', { improve: 0 });

    // Should NOT have printed any "Wlasnie wbiles postepy" message
    const improveCalls = client.println.mock.calls.filter(
      (c: any[]) => c[0]?.text?.includes?.('Wlasnie wbiles postepy')
    );
    expect(improveCalls).toHaveLength(0);

    // Lifetime for new character should be empty (no false entries)
    showLifetime();
    const printed = client.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 0 postepow/);
  });

  describe('postępy waiting from the first-run wizard', () => {
    const lifetimeOf = (name: string) => JSON.parse(localStorage.getItem(`${name}:improve_counter_lifetime`) ?? '{}').entries;

    test('are merged when their character logs in, and only then', () => {
      addPendingImproveImports({ Nowy: [{ date: '2024/5/9', count: 3 }], Inny: [{ date: '2024/5/9', count: 7 }] });
      expect(lifetimeOf('nowy')).toBeUndefined();

      characterStorage.setCharacter('nowy');

      expect(lifetimeOf('nowy')).toEqual([{ date: '2024/5/9', count: 3 }]);
      expect(Object.keys(getPendingImproveImports()), 'the other character keeps waiting').toEqual(['inny']);
      expect(lifetimeOf('inny')).toBeUndefined();
    });

    test('raise a day the character already has to the imported count', () => {
      characterStorage.setCharacter('stary');
      characterStorage.set('improve_counter_lifetime', { entries: [{ date: '2024/5/9', count: 2 }, { date: '2024/5/10', count: 1 }] });
      characterStorage.setCharacter('ktos');

      addPendingImproveImports({ Stary: [{ date: '2024/5/9', count: 5 }] });
      characterStorage.setCharacter('stary');

      expect(lifetimeOf('stary')).toEqual([{ date: '2024/5/9', count: 5 }, { date: '2024/5/10', count: 1 }]);
      expect(getPendingImproveImports()).toEqual({});
    });

    test('for the character already playing are merged at once', () => {
      characterStorage.setCharacter('gracz');
      addPendingImproveImports({ Gracz: [{ date: '2024/5/9', count: 4 }] });
      expect(lifetimeOf('gracz')).toEqual([{ date: '2024/5/9', count: 4 }]);
    });
  });

  test('does not re-add improvements when reconnecting with same object number', () => {
    // simulate existing data: level 2 already recorded for object 1
    const c = new FakeClient();
    initKillCounter((c as unknown) as any, []);
    characterStorage.set('kill_counter', {} as any);
    characterStorage.set('kill_counter_session', {} as any);
    const als: { pattern: RegExp; callback: any }[] = [];
    characterStorage.set('improve_counter', { level: 2, lastObjNum: 1 });
    characterStorage.set('improve_counter_lifetime', { entries: [{ date: '1970/1/1', count: 2 }] });
    initImproveCounter((c as unknown) as any, als);
    // same object number reports same level again
    characterStorage.set('object_num','1');
    // server replays improvements from 1 to 2 on reconnect
    c.dispatch('gmcp.char.state', { improve: 1 });
    c.dispatch('gmcp.char.state', { improve: 2 });
    const showLife = als.find((a) => a.pattern.source === '\\/postepy2$')!.callback;
    showLife();
    const printed = c.print.mock.calls[0][0]?.text;
    expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY: 2 postepow/);
  });
  test('catches up levels gained on another device without announcing them', () => {
    const improveLines = () => client.println.mock.calls
      .map((c: any[]) => c[0]?.text as string)
      .filter((t) => t?.includes('postep') || t?.includes('Postep'));
    client.dispatch('gmcp.char.state', { improve: 3 });
    client.println.mockClear();

    // Switched to the phone and back: the same life reconnects three levels up
    client.dispatch('client.disconnect');
    jest.advanceTimersByTime(48 * 60000);
    client.dispatch('gmcp.char.state', { improve: 7 });
    expect(improveLines()).toEqual(['\tPostepy od ostatniego polaczenia: male -> dosc duze']);

    showLifetime();
    expect(client.print.mock.calls[0][0]?.text).toMatch(/WSZYSTKICH DO TEJ PORY: 7 postepow/);

    // Live improvements after that are announced again
    client.println.mockClear();
    client.dispatch('gmcp.char.state', { improve: 8 });
    expect(improveLines()).toEqual(['\tWlasnie wbiles postepy: znaczne (czas:   0:00)']);
  });

  test('keeps announcing improvements after a proxy resume', () => {
    const improveLines = () => client.println.mock.calls
      .map((c: any[]) => c[0]?.text as string)
      .filter((t) => t?.includes('postep') || t?.includes('Postep'));
    client.dispatch('gmcp.char.state', { improve: 3 });
    client.println.mockClear();

    // The phone blinked: the proxy hands back the same session, no level resent
    client.dispatch('client.disconnect');
    client.dispatch('proxy.session', { type: 'session', resumed: true });
    jest.advanceTimersByTime(60000);
    client.dispatch('gmcp.char.state', { improve: 4 });
    expect(improveLines()).toEqual(['\tWlasnie wbiles postepy: nieduze (czas:   1:00)']);
  });

  test('keeps the time after a proxy resume that lost a few bytes', () => {
    const improveLines = () => client.println.mock.calls
      .map((c: any[]) => c[0]?.text as string)
      .filter((t) => t?.includes('postep') || t?.includes('Postep'));
    client.dispatch('gmcp.char.state', { improve: 3 });
    client.println.mockClear();

    // A phone socket dying with output in flight: same session, same device
    client.dispatch('client.disconnect');
    client.dispatch('proxy.session', { type: 'session', resumed: true, droppedBytes: 512 });
    jest.advanceTimersByTime(60000);
    client.dispatch('gmcp.char.state', { improve: 4 });
    expect(improveLines()).toEqual(['\tWlasnie wbiles postepy: nieduze (czas:   1:00)']);
  });

  test('catches up when the game session ended while away', () => {
    const improveLines = () => client.println.mock.calls
      .map((c: any[]) => c[0]?.text as string)
      .filter((t) => t?.includes('postep') || t?.includes('Postep'));
    client.dispatch('gmcp.char.state', { improve: 3 });
    client.println.mockClear();

    client.dispatch('client.disconnect');
    client.dispatch('proxy.session', { type: 'session', resumed: false });
    client.dispatch('gmcp.char.state', { improve: 5 });
    expect(improveLines()).toEqual(['\tPostepy od ostatniego polaczenia: male -> zadowalajace']);
  });

  test('times a replayed improvement by when the server sent it', () => {
    const improveLines = () => client.println.mock.calls
      .map((c: any[]) => c[0]?.text as string)
      .filter((t) => t?.includes('postep') || t?.includes('Postep'));
    client.dispatch('gmcp.char.state', { improve: 3 });
    client.println.mockClear();

    client.dispatch('client.disconnect');
    jest.advanceTimersByTime(5 * 60000);
    client.dispatch('proxy.session', { type: 'session', resumed: true });
    // Gained two minutes in, replayed five minutes in
    runWithEventTime(Date.now() - 3 * 60000, () => client.dispatch('gmcp.char.state', { improve: 4 }));
    expect(improveLines()).toEqual(['\tWlasnie wbiles postepy: nieduze (czas:   2:00)']);
  });

  test('an improvement ends the wait for the first fight', () => {
    client.dispatch('gmcp.char.state', { improve: 1 });
    // A reset mid-session waits for combat; none is seen
    reset();
    jest.advanceTimersByTime(60000);
    parse('Zabiles smoka chaosu.');
    client.dispatch('gmcp.char.state', { improve: 2 });
    jest.advanceTimersByTime(30000);
    show();
    const printed = client.print.mock.calls.at(-1)[0]?.text;
    expect(printed).toMatch(/Od ostatniego postepu:\s+0:30 : zabici: 0\/0/);
    parse('Zabiles smoka chaosu.');
    show();
    expect(client.print.mock.calls.at(-1)[0]?.text).toMatch(/zabici: 1\/1/);
  });
  describe('kills since the last improvement', () => {
    const killsLine = () => {
      client.print.mockClear();
      show();
      return client.print.mock.calls[0][0]?.text.match(/Od ostatniego postepu: .*zabici: (-?\d+)\/(-?\d+)/)?.slice(1, 3);
    };

    test('carry on from the session taken over from another device, never negative', () => {
      client.dispatch('gmcp.char.state', { improve: 2 });
      parse('Zabiles smoka chaosu.');
      // The other device fought on: 40 kills of its own session since the last improvement
      const stored = characterStorage.get('improve_counter') as any;
      characterStorage.set('improve_counter', {
        ...stored, lastKills: { my: 40, team: 0 }, killsSince: { my: 40, team: 2 },
      });
      // ...while this device's session kill counter starts over
      characterStorage.set('kill_counter_session', {} as any);
      expect(killsLine()).toEqual(['40', '42']);

      parse('Zabiles smoka chaosu.');
      client.dispatch('gmcp.char.state', { improve: 3 });
      const entries = (characterStorage.get('improve_counter') as any).entries;
      expect(entries[entries.length - 1]).toMatchObject({ killsMy: 41, killsTeam: 2 });
      expect(killsLine()).toEqual(['0', '0']);
    });

    test('a session stored as a kill snapshot of another device counts from zero', () => {
      client.dispatch('gmcp.char.state', { improve: 2 });
      const stored = characterStorage.get('improve_counter') as any;
      const { killsSince: _, ...legacy } = stored;
      characterStorage.set('improve_counter', { ...legacy, lastKills: { my: 40, team: 5 } });
      expect(killsLine()).toEqual(['0', '0']);
      parse('Zabiles smoka chaosu.');
      expect(killsLine()).toEqual(['1', '1']);
    });

    test('are not touched by /zabici_reset', () => {
      client.dispatch('gmcp.char.state', { improve: 2 });
      parse('Zabiles smoka chaosu.');
      parse('Zabiles smoka chaosu.');
      characterStorage.set('kill_counter_session', {} as any);
      expect(killsLine()).toEqual(['2', '2']);
    });
  });

  describe('tied to the life (object number)', () => {
    const today = '2026/1/15';
    const lifetime = () => characterStorage.get('improve_counter_lifetime') as any;

    test('counts improvements under the current life', () => {
      client.dispatch('gmcp.char.state', { improve: 2 });
      expect(lifetime().entries).toEqual([{ date: today, count: 0, lives: { 1: { count: 2 } } }]);
    });

    test('does not count again a life another device already counted', () => {
      // Synced from the device that played life 7 up to level 3
      characterStorage.set('improve_counter_lifetime', { entries: [{ date: today, count: 0, lives: { 7: { count: 3 } } }] });
      // This device resumes that session with stale state of an older life
      characterStorage.set('improve_counter', { level: 2, lastObjNum: 1, obj: 1, entries: [] });
      client.dispatch('reset', undefined);
      characterStorage.set('object_num', '7');
      client.dispatch('gmcp.char.state', { improve: 3 });
      showLifetime();
      expect(client.print.mock.calls[0][0]?.text).toMatch(/WSZYSTKICH DO TEJ PORY: 3 postepow/);

      client.print.mockClear();
      client.dispatch('gmcp.char.state', { improve: 4 });
      showLifetime();
      expect(client.print.mock.calls[0][0]?.text).toMatch(/WSZYSTKICH DO TEJ PORY: 4 postepow/);
      expect(lifetime().entries[0].lives).toEqual({ 7: { count: 4 } });
    });

    test('a new life after relog counts from zero and starts a new list', () => {
      client.dispatch('gmcp.char.state', { improve: 1 });
      jest.advanceTimersByTime(10000);
      client.dispatch('gmcp.char.state', { improve: 2 });
      expect((characterStorage.get('improve_counter') as any).entries).toHaveLength(2);

      client.dispatch('reset', undefined);
      characterStorage.set('object_num', '2');
      client.dispatch('gmcp.char.state', { improve: 2 });

      const stored = characterStorage.get('improve_counter') as any;
      expect(stored.entries).toEqual([]);
      expect(stored.obj).toBe(2);
      expect(lifetime().entries[0].lives).toEqual({ 1: { count: 2 }, 2: { count: 2 } });
      showLifetime();
      expect(client.print.mock.calls[0][0]?.text).toMatch(/WSZYSTKICH DO TEJ PORY: 4 postepow/);
    });

    test('manual reset of /postepy keeps the life and marks the entries cleared', () => {
      client.dispatch('gmcp.char.state', { improve: 1 });
      client.dispatch('gmcp.char.state', { improve: 2 });
      reset();
      const stored = characterStorage.get('improve_counter') as any;
      expect(stored.entries).toEqual([]);
      expect(stored.obj).toBe(1);
      expect(stored.clearedAt).toBe(Date.now());
    });

    test('records the next improvement after /postepy_reset, also once sync merges the session back', () => {
      const improveLines = () => client.println.mock.calls
        .map((c: any[]) => c[0]?.text as string)
        .filter((t) => t?.includes('postep') || t?.includes('Postep'));
      client.dispatch('gmcp.char.state', { improve: 8 });
      const synced = characterStorage.get('improve_counter') as any;
      jest.advanceTimersByTime(60000);
      reset();
      client.println.mockClear();
      // Sync merges what it last saw of this life with the reset, and writes it back
      characterStorage.set('improve_counter', mergeImproveSessions(characterStorage.get('improve_counter') as any, synced) as any);
      client.dispatch('gmcp.char.state', { improve: 9 });
      expect(improveLines()).toEqual([expect.stringMatching(/Wlasnie wbiles postepy: duze/)]);
      expect((characterStorage.get('improve_counter') as any).entries.map((e: any) => e.state)).toEqual(['duze']);
    });

    test('/postepy2_reset survives sync: days stay, empty, and the lives are cleared', () => {
      client.dispatch('gmcp.char.state', { improve: 2 });
      const before = lifetime().entries[0].lives[1];
      aliases.find((a) => a.pattern.source.includes('postepy2_reset'))!.callback();
      const day = lifetime().entries[0];
      expect(day).toMatchObject({ date: today, count: 0, lives: { 1: { count: 0, clearedAt: Date.now() } } });
      // The count synced before the reset loses to the clear
      expect(mergeLifeCounts(before, day.lives[1])).toEqual(day.lives[1]);
      expect(getLifetimeData()).toEqual([]);

      client.dispatch('gmcp.char.state', { improve: 3 });
      expect(getLifetimeData()).toEqual([{ date: today, count: 1 }]);
    });

    test('edits of a day keep its lives and correct the manual part', () => {
      characterStorage.set('improve_counter_lifetime', { entries: [{ date: today, count: 1, lives: { 7: { count: 3 } } }] });
      expect(getLifetimeData()).toEqual([{ date: today, count: 4 }]);
      editLifetimeEntry(0, 2);
      expect(lifetime().entries).toEqual([{ date: today, count: -1, lives: { 7: { count: 3 } } }]);
      expect(getLifetimeData()).toEqual([{ date: today, count: 2 }]);
      mergeLifetimeData([{ date: today, count: 5 }], 'max');
      expect(getLifetimeData()).toEqual([{ date: today, count: 5 }]);
    });
  });

  describe('narrow console', () => {
    const recordSome = () => {
      client.dispatch('gmcp.char.state', { improve: 2 });
      parse('Zabiles smoka chaosu.');
      jest.advanceTimersByTime(30000);
      client.dispatch('gmcp.char.state', { improve: 3 });
    };
    const lineWidths = (text: string) => text.split('\n').filter(Boolean).map((l) => l.length);

    test('keeps the full 74-column /postepy table on a wide console', () => {
      (client as any).contentWidth = 120;
      recordSome();
      show();
      const printed: string = client.print.mock.calls[0][0]?.text;
      expect(new Set(lineWidths(printed))).toEqual(new Set([74]));
      expect(printed).toMatch(/2\. male {12}: \d{2}\/\d{2} [\d:]{8} : czas   0:30 : zabici 1\/1/);
    });

    test('fits /postepy to the console width and wraps rows instead of truncating', () => {
      (client as any).contentWidth = 40;
      recordSome();
      show();
      const printed: string = client.print.mock.calls[0][0]?.text;
      expect(new Set(lineWidths(printed))).toEqual(new Set([40]));
      expect(printed).toMatch(/2\. male : \d{2}\/\d{2} [\d:]{8}/);
      expect(printed).toMatch(/czas 0:30 : zabici 1\/1/);
      expect(printed).toMatch(/Dzisiaj: 3/);
      expect(printed).toMatch(/Od ostatniego postepu: 0:00/);
      expect(printed).toMatch(/zabici: 0\/0/);
    });

    test('fits /postepy2 to the console width', () => {
      (client as any).contentWidth = 36;
      recordSome();
      showLifetime();
      const printed: string = client.print.mock.calls[0][0]?.text;
      expect(new Set(lineWidths(printed))).toEqual(new Set([36]));
      expect(printed).toMatch(/- male/);
      expect(printed).toMatch(/WSZYSTKICH DO TEJ PORY:/);
      expect(printed).toMatch(/\| {3}3 postepow/);
    });

    test('never draws narrower than the minimum width', () => {
      (client as any).contentWidth = 10;
      show();
      const printed: string = client.print.mock.calls[0][0]?.text;
      expect(new Set(lineWidths(printed))).toEqual(new Set([30]));
    });
  });
});
