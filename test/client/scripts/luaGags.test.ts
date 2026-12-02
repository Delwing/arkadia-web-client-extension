import { isHitOnMe } from '@client/scripts/luaGags';
import registerLuaGagTriggers from '@client/scripts/luaGags';
import { AnsiAwareBuffer } from '@client/ansi/FormatState';
import Triggers from '@client/Triggers';

describe('isHitOnMe', () => {
    test.each([
        'Silnym wymachem swojego archaicznego zdobionego topora trafiasz gburowatego jasnowlosego krasnoluda chaosu w korpus, pozostawiajac na jego ciele niewielka rane.',
        'Uderzenie twojego archaicznego zdobionego topora pozostawia na ciele gburowatego jasnowlosego krasnoluda chaosu dluga, czerwona szrame.',
        'Bardzo ciezko ranisz zielonoskorego orka.',
        'Bierzesz plynny zamach swoim toporem, jednak niecelny cios zupelnie mija przeciwnika.',
    ])('my own hit is not a hit on me: %s', line => {
        expect(isHitOnMe(line)).toBe(false);
    });

    test.each([
        'Gburowaty jasnowlosy krasnolud chaosu ledwo muska cie jednorecznym krasnoludzkim toporem, trafiajac cie w nogi.',
        'Zielonoskory ork rani ciebie w glowe.',
        'Ork zadaje ci potezny cios.',
        'Ork rani cię w głowę.',
    ])('a blow naming me lands on me: %s', line => {
        expect(isHitOnMe(line)).toBe(true);
    });
});

describe('gags disabled in Mudlet stay off', () => {
    class GagClient {
        Triggers = new Triggers(({} as unknown) as any);
        on = () => () => {};
        sendEvent = jest.fn();
        print = jest.fn();
        drawWeaponCommand = 'dobadz';
        TeamManager = { getTeamMembers: () => [] as string[] };
        FunctionalBind = { newMessage: jest.fn(), set: jest.fn(), setCategory: jest.fn(), getLabel: () => 'F1' };
    }

    const gagPrefixes = (client: GagClient) =>
        client.sendEvent.mock.calls.filter(c => c[0] === 'combat.gag').map(c => c[1].prefix);

    // The berlo has its own trigger group upstream, but it is disabled there:
    // the gem-weapon group already gags it. Both firing gave "[1/7] [1/6]".
    test.each([
        ['Wykorzystujesz umiejetnie ped starozytnego koscianego berla, ledwie zahaczajac czerwonookiego bezwzglednego orka w prawe ramie.', ['1/6']],
        ['Bierzesz straszliwy zamach starozytnym koscianym berlem, bolesnie obijajac czerwonookiego bezwzglednego orka w nogi.', ['3/6']],
        ['Mocne uderzenie twojego starozytnego koscianego berla zahacza czerwonookiego bezwzglednego orka, a wydobywajacy sie z broni strumien goracej pary powoduje znaczne obrazenia.', ['KAMIEN 2/4']],
    ])('the starozytne kosciane berlo gets one prefix: %s', (text, expected) => {
        const client = new GagClient();
        registerLuaGagTriggers((client as unknown) as any);
        Triggers.prototype.parseLine.call(client.Triggers, new AnsiAwareBuffer(text), 'combat.avatar');
        expect(gagPrefixes(client)).toEqual(expected);
    });
});
