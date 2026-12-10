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

describe('reported lines that went ungagged (#1475, #1479)', () => {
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

    test.each([
        ['Eleganckim wypadem omijasz obrone czerwonookiego nerwowego orka i wyprowadzonym z poteznego zamachu ciosem szponiastej dwusegmentowej maczugi doglebnie ranisz go w korpus, rozpylajac deszcz jego krwi.', ['6/7']],
        ['Kolczasty kaczoglowy mutant nagle wybija sie z obu nog i skacze na ciebie stroszac kolce, lecz caly impet zatrzymuje sie na kunsztownym lekkim pancerzu.', ['zbr']],
        ['Kolczasty kaczoglowy mutant nagle wybija sie z obu nog i skacze na ciebie stroszac kolce, lecz w pore oslaniasz sie okraglym migotliwym puklerzem.', ['tar']],
        ['Nagle masywna ciemna wietrzyca wzbija sie w powietrze probujac dosiegnac cie szponami u nog, lecz ty odpychasz ja okraglym migotliwym puklerzem.', ['tar']],
        ['Katem oka dostrzegasz, iz Bullwa szykuje sie do skoku na ciebie. Walisz ja wiec momentalnie platem okraglego migotliwego puklerza, na moment jeszcze usadawiajac mocniej na ziemi.', ['tar']],
        ['Oslizgly kaczoglowy mutant z glosnym charkotem nabiera powietrza w pluca, po czym pluje na ciebie syczacym kwasem, lecz w pore udaje ci sie uskoczyc, unikajac ran.', ['unk']],
        ['Szelest pior towarzyszy naglemu atakowi niebieskopiorej szybkiej harpii, gdy ta rzuca sie w twoim kierunku z wysunietymi ostrymi szponami. Tylko lut szczescia sprawia, ze w ostatniej chwili udaje ci sie uniknac tego zdradzieckiego ciosu. Pelen rozdraznienia syk wydobywa sie spomiedzy wydatnych ust niebieskopiorej szybkiej harpii.', ['unk']],
        ['Mackowaty wilczoglowy mutant uderza jedna ze swych biczowatych macek, lecz szybko kontrujesz atak ciosem starozytnego koscianego berla.', ['par']],
        ['Ustawiasz sie bokiem wobec brudnego krotkonogiego snotlinga i gdy ten odbija sie od ziemi zamaszystym uderzeniem leciwego wojskowego morgensterna odrzucasz go dobre kilka stop na bok.', ['par']],
        ['Odbiwszy sie od ziemi brudny krotkonogi snotling doskakuje do ciebie, nieumiejetnie probujac trafic cie dluga stara galezia.', ['unk']],
        ['Szpony przygarbionego zawzietego ambulla tna powietrze tuz przy twojej glowie.', ['0/6']],
        ['Niespodziewanie trzyreki kaczoglowy mutant uderza cie swymi szczypcami, nieznacznie tylko muskajac cie w korpus.', ['1/6']],
        ['Mackowaty niedzwiedzioglowy mutant uderza jedna ze swych biczowatych macek, powierzchownie raniac cie w prawe ramie.', ['2/6']],
        ['Ogoniasty wilczoglowy mutant pochyla sie nieznacznie i uderza cie swym skorpionim zadlem, raniac cie w korpus.', ['3/6']],
    ])('%s', (text, expected) => {
        const client = new GagClient();
        registerLuaGagTriggers((client as unknown) as any);
        Triggers.prototype.parseLine.call(client.Triggers, new AnsiAwareBuffer(text), 'combat.avatar');
        expect(gagPrefixes(client)).toEqual(expected);
    });
});
