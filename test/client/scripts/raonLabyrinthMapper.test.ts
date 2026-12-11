import {createRaonHarness, RaonHarness} from './raonHarness';

const ROOM_A = 'Osnutymi zwiewna pajeczyna mroku korytarzami wedruje ciezka cisza.';
const ROOM_B = 'Ograniczona scianami z bialego marmuru, zamglona przestrzen wypelniona jest chlodem.';
const ROOM_C = 'Sale i korytarze, puste i ciche, zdaja sie ciagnac w nieskonczonosc.';
const GRIFFINS = 'Pograzone w ciszy pomieszczenie strzezone jest przez cztery kamienne gryfy.';
const BOWL = 'Okragla komnata o pustych, wylozonych snieznobialym marmurem scianach wypelniona jest przenikliwym, budzacym uczucie niepokoju chlodem, a ciemnosc unoszaca sie nad twa glowa niczym grozna, burzowa chmura, calkowicie przeslania sklepienie. Na srodku sali znajduje sie krysztalowa misa o zdobionych rubinami, rzezbionych krawedziach, przypominajaca swym ksztaltem nieco naczynie ofiarne, nierzadko spotykane w rozrzuconych po swiecie swiatyniach roznych bostw. Gladkie lustro kamiennej posadzki polyskuje niebezpiecznie niczym tafla lodu, a pojawiajace sie pod jej powierzchnia, blade twarze o pozbawionych teczowek oczach, przypatruja ci sie w przytlaczajacej, oskarzajacej ciszy.';
const BOWL_TURNED = 'Okragla komnata o pustych, wylozonych snieznobialym marmurem scianach wypelniona jest przenikliwym, budzacym uczucie niepokoju chlodem, a ciemnosc wiszaca nad twa glowa niczym grozna, burzowa chmura, calkowicie przeslania sklepienie. Ze znajdujacej sie na srodku pomieszczenia, krysztalowej misy unosza sie zwiewne smuzki bialego dymu, podrygujace delikatnie w takt zapomnianej melodii, ktorej rytmu nie potrafisz pojac, a dzwieku nie jestes w stanie uslyszec. Gladkie lustro kamiennej posadzki polyskuje niebezpiecznie niczym tafla lodu, a pojawiajace sie pod jej powierzchnia, blade twarze o pozbawionych teczowek oczach, przypatruja ci sie w przytlaczajacej, oskarzajacej ciszy.';
const CHAPEL ='Dlugie rzedy law ciagna sie od poteznych drzwi, w strone zniszczonego posagu.';

describe('raon labyrinth mapper', () => {
    let h: RaonHarness;
    const last = () => h.statusLines().at(-1);

    beforeEach(async () => {
        vi.resetModules();
        h = await createRaonHarness();
        h.enterEntry();
        h.command('s');
        h.room(ROOM_A, ['n', 's', 'e']);
    });

    test('maps a step taken with the s! bypass', () => {
        h.command('s!');
        h.room(GRIFFINS, ['n', 'se', 'w']);

        expect(last()).toBe('[Raon] Pokoj 2/2 [GRYFY] | polnoc [1], poludniowy-wschod, zachod');
    });

    test('ignores a bang on something that is not a direction', () => {
        h.command('kup!');
        h.room(GRIFFINS, ['n', 'se', 'w']);

        expect(h.statusLines()).toHaveLength(1);
    });

    test('an unseen step back into the source room does not link the room to itself', () => {
        // The mapper believes we are still in A (the move away went unseen) and we walk back in.
        h.command('n');
        h.room(ROOM_A, ['n', 's', 'e']);

        expect(last()).toBe('[Raon] Pokoj 1/1 | polnoc [wyjscie], poludnie, wschod');
    });

    test('the bowl room stays one room after the bowl is turned', () => {
        h.command('s');
        h.room(BOWL, ['n']);
        expect(last()).toBe('[Raon] Pokoj 2/2 [MISA] | polnoc [1]');

        h.command('n');
        h.room(ROOM_A, ['n', 's', 'e']);
        h.command('s');
        h.room(BOWL_TURNED, ['n']);
        expect(last()).toBe('[Raon] Pokoj 2/2 [MISA] | polnoc [1]');
    });

    test('the moving statues call for lowered weapons', () => {
        const line = 'Kamienne postacie uzbrojonych kobiet, trzymajace wieczna warte przy wejsciach do sali, zdaja sie zmieniac nieznacznie swe pozycje, a ich tajemnicze, blyszczace oczy sledza kazdy twoj ruch i kazda mysl zrodzona przez kuty zimnem umysl.';
        h.client.FunctionalBind.set = vi.fn();
        h.line(line);
        expect(h.client.FunctionalBind.set).toHaveBeenCalledWith('opusc bronie');
    });

    test('the chapel keeps the number its placeholder had', () => {
        h.command('e');
        h.room(ROOM_B, ['w', 'n', 's'], ['Zamkniete masywne drzwi prowadzace na poludnie.']);
        expect(last()).toBe('[Raon] Pokoj 2/3 | zachod [1], polnoc, poludnie [3]');

        h.command('n');
        h.room(ROOM_C, ['s']);
        h.command('s');
        h.room(ROOM_B, ['w', 'n', 's']);
        h.command('s');
        h.room(CHAPEL, ['n'], ['Otwarte masywne drzwi prowadzace na polnoc.']);
        expect(last()).toBe('[Raon] Pokoj 3/4 [CEREMONIALNA] | polnoc [2]');

        h.command('n');
        h.room(ROOM_B, ['w', 'n', 's']);
        expect(last()).toBe('[Raon] Pokoj 2/4 | zachod [1], polnoc [4], poludnie [3]');
    });
});
