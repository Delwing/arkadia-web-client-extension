import { beforeEach, describe, expect, test, vi } from 'vitest';
import initHerbCounter from '@client/scripts/herbCounter';
import { FakeClient } from './helpers/herbClient';
import { characterStorage } from '@modules/core/storage';
import loadHerbs from '@client/scripts/herbsLoader';
import type { HerbsData } from '@client/scripts/herbsLoader';

vi.mock('@client/scripts/herbsLoader', async importOriginal => ({
    ...await importOriginal<object>(), default: vi.fn(),
}));

const data = {
    version: 1,
    herb_id_to_odmiana: Object.fromEntries(['arnika', 'deliona', 'mieta', 'mandragora', 'hyzop'].map(id => [id, {biernik: `opis ${id}`} ])),
    herb_id_to_use: {
        arnika: [{action: 'zjedz', effect: '-zmc'}],
        deliona: [{action: 'zjedz', effect: '-zmc'}],
        mieta: [{action: 'przezuj', effect: '+glod'}, {action: 'rozetrzyj', effect: '+kon'}, {action: 'powachaj', effect: '-zmc'}],
        mandragora: [{action: 'rozgryz', effect: '+man'}],
        hyzop: [{action: 'zjedz', effect: '+mana +glod'}],
    },
} as unknown as HerbsData;

let client: FakeClient;
let command: (value: string) => Promise<void>;
const queue = (kind = 'zme') => client.herbManager.getApplicationState().queues.find((q: any) => q.kind === kind);
const stock = {1: {herbs: {arnika: 2, mieta: 3, deliona: 50, hyzop: 2, mandragora: 2}}, 2: {herbs: {arnika: 1}}};

beforeEach(async () => {
    localStorage.clear();
    characterStorage.setCharacter('QueueTester');
    vi.mocked(loadHerbs).mockReset().mockResolvedValue(data);
    characterStorage.set('herb_counts', stock);
    client = new FakeClient();
    await initHerbCounter(client as any, client.aliases);
    command = async value => {
        const alias = client.aliases.find(alias => alias.pattern.test(value));
        expect(alias, value).toBeDefined();
        await alias!.callback(value.match(alias!.pattern)!);
    };
});

describe('native herb application queues', () => {
    test('chooses the matching use, rotates A–Z, sums bags, excludes deliona and keeps queues independent', async () => {
        expect(queue().entries).toEqual([
            {herbId: 'arnika', action: 'zjedz', count: 3},
            {herbId: 'mieta', action: 'powachaj', count: 3},
        ]);
        await command('/zapl zme');
        expect(client.sendCommand.mock.calls.map(call => call[0])).toEqual([
            'otworz 1. swoj woreczek', 'wez 1 opis arnika z 1. swojego woreczka',
            'zamknij 1. swoj woreczek', 'zjedz opis arnika',
        ]);
        expect(queue().next).toBe('mieta');
        await command('/zapl kon');
        expect(client.sendCommand).toHaveBeenLastCalledWith('rozetrzyj opis mieta');
        expect(queue().next).toBe('mieta');
        await command('/zapl zme');
        expect(client.sendCommand).toHaveBeenLastCalledWith('powachaj opis mieta');
        expect(queue().next).toBe('arnika');
        await command('/zapl man');
        expect(client.sendCommand).toHaveBeenLastCalledWith('zjedz opis hyzop');
        await command('/zapl man');
        expect(client.sendCommand).toHaveBeenLastCalledWith('rozgryz opis mandragora');
        expect(queue('man').next).toBe('hyzop');
    });

    test('preview, skip and resets send no game commands or change stock', async () => {
        const opened = vi.fn(); client.on('herbManagerOpen', opened);
        await command('/zapl');
        expect(opened).toHaveBeenCalledWith({mode: 'queues'});
        client.herbManager.skipApplication('zme');
        expect(queue().next).toBe('mieta');
        client.herbManager.skipApplication('man');
        await command('/zapl! zme');
        expect(queue().next).toBe('arnika');
        expect(queue('man').next).toBe('mandragora');
        await command('/zapl!');
        expect(queue('man').next).toBe('hyzop');
        expect(client.herbManager.getBags()).toEqual(stock);
        expect(client.sendCommand).not.toHaveBeenCalled();
    });

    test('depletion, recount and replenishment preserve the alphabetical cursor', async () => {
        client.herbManager.setBags({1: {herbs: {arnika: 1, mieta: 2}}});
        await command('/zapl zme');
        expect(queue().entries.map((e: any) => e.herbId)).toEqual(['mieta']);
        client.herbManager.setBags({4: {herbs: {arnika: 5, mieta: 2}}});
        expect(queue().next).toBe('mieta');
        await command('/zapl zme');
        expect(queue().next).toBe('arnika');
    });

    test('empty queue sends no use or pre/post commands', async () => {
        characterStorage.set('settings', {herbPreUseCommand: 'opusc bron', herbPostUseCommand: 'dobadz bron'} as any);
        client.herbManager.setBags({1: {herbs: {deliona: 20}}});
        await command('/zapl zme');
        expect(client.sendCommand).not.toHaveBeenCalled();
        expect(client.println).toHaveBeenCalledWith(expect.stringContaining('Brak ziół'));
    });

    test('respects pre/post settings and rejects overlapping uses before advancing twice', async () => {
        characterStorage.set('settings', {herbPreUseCommand: 'opusc bron', herbPostUseCommand: 'dobadz bron'} as any);
        const first = command('/zapl zme');
        client.herbManager.skipApplication('zme');
        client.herbManager.resetApplication();
        await command('/zapl zme');
        await first;
        const sent = client.sendCommand.mock.calls.map(call => call[0]);
        expect(sent[0]).toBe('opusc bron');
        expect(sent.at(-1)).toBe('dobadz bron');
        expect(sent.filter(cmd => cmd.startsWith('zjedz'))).toHaveLength(1);
        expect(queue().next).toBe('mieta');
    });

    test('character change cancels pending use and resets cursors', async () => {
        client.herbManager.skipApplication('zme');
        const pending = command('/zapl zme');
        characterStorage.setCharacter('AnotherQueueTester');
        await pending;
        expect(client.sendCommand).not.toHaveBeenCalled();
        client.herbManager.setBags(stock);
        expect(queue().next).toBe('arnika');
    });

    test('does not use or advance when stock disappears before withdrawal', async () => {
        characterStorage.set('settings', {herbPreUseCommand: 'opusc bron', herbPostUseCommand: 'dobadz bron'} as any);
        client.sendCommand.mockImplementation((cmd: string) => {
            if (cmd === 'opusc bron') client.herbManager.setBags({});
        });
        await command('/zapl zme');
        expect(client.sendCommand.mock.calls.map(call => call[0])).toEqual(['opusc bron', 'dobadz bron']);
        client.herbManager.setBags(stock);
        expect(queue().next).toBe('arnika');
    });

    test('a bag scan blocks application until it finishes', async () => {
        await command('/ziola_buduj');
        client.sendCommand.mockClear();
        await command('/zapl zme');
        expect(client.sendCommand).not.toHaveBeenCalled();
        client.dispatch('client.disconnect', undefined);
    });

    test('disconnect cancels pending use without issuing commands', async () => {
        const pending = command('/zapl zme');
        client.dispatch('client.disconnect', undefined);
        await pending;
        expect(client.sendCommand).not.toHaveBeenCalled();
        expect(queue().next).toBe('arnika');
    });
});
