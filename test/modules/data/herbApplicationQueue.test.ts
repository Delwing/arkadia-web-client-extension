import { expect, test } from 'vitest';
import { applicationEntries } from '@modules/data/herbApplicationQueue';
import type { HerbsData } from '@modules/data/dataStores/herbsStore';

test('matches whole effect tokens and ignores unbound, smoking and poisonous uses', () => {
    const data = {herb_id_to_use: {
        safe: [{action: 'zjedz', effect: '<green>+mana<reset> +glod'}, {action: 'przezuj', effect: '+man'}],
        poison: [{action: 'zjedz', effect: '+mana tr'}],
        unbound: [{action: 'zjedz', effect: '+mana', dont_bind: true}],
        smoke: [{action: 'pal', effect: '+mana', smokable: true}],
        unknown: [{action: 'zjedz', effect: '+mana?'}],
    }} as unknown as HerbsData;
    expect(applicationEntries('man', data, {smoke: 4, safe: 2, poison: 3, unknown: 1, unbound: 6})).toEqual([
        {herbId: 'safe', action: 'zjedz', count: 2},
    ]);
});
