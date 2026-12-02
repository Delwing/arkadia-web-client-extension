# Zioła

Moduł licznika ziół pozwala zliczyć zawartość wszystkich noszonych woreczków z ziołami i zapisać te dane w pamięci przeglądarki.

## Komendy

| Komenda | Opis |
|---------|------|
| `/ziola_buduj` | Przeglądaj woreczki i zapisz ich zawartość |
| `/woreczki_buduj` | Oceń stan wszystkich woreczków i zapisz w liczniku |
| `/ziola_pokaz` | Wyświetl ostatnie podsumowanie ziół (bez listy woreczków) |
| `/ziola` | Otwórz okno ziół (w ostatnio używanym trybie) |
| `/ziola2` | Otwórz okno ziół od razu w trybie Lista |

## Okno ziół

Okno ma cztery tryby, przełączane w nagłówku:

- **Woreczki** - zawartość każdego woreczka; zioła można przeciągać między woreczkami i przekazywać innym (przycisk **Daj**, opis niżej). Ctrl+klik (Cmd+klik na Macu) zaznacza kilka ziół - przeciągnięcie dowolnego z zaznaczonych przenosi wszystkie naraz, a zwykły klik lub Esc czyści zaznaczenie. Kliknięcie nagłówka woreczka zaznacza całą jego zawartość (z Ctrl dokłada ją do zaznaczenia, ponowne kliknięcie odznacza).
- **Lista** - zwarta lista: jedna linia na zioło z sumą ze wszystkich woreczków, każde użycie z efektem i przyciskami 1/3/5 (wysyłają `/zi akcja ziolo ilosc`; przycisków nigdy nie ma więcej niż posiadanych sztuk). Zioła do palenia mają przycisk **nabij**.
- **Efekty** - zioła pogrupowane według tego, co robią (Leczenie, Zmęczenie, Odtrutki, Odporność, Mana, Cechy…). Zioło z kilkoma efektami pojawia się w każdej swojej grupie. Skutki uboczne są oznaczone na pomarańczowo, trucizny na czerwono - grupa **Trucizny** nie ma przycisków użycia. Gwiazdka przypina grupę na górę.
- **Katalog** - wszystkie zioła znane klientowi, także te, których nie masz. Działa bez wcześniejszego `/ziola_buduj`. Pokazuje opisy i wszystkie zapisane zastosowania, również te pomijane w skrótach. Ilości pochodzą z licznika woreczków; przy zerowym zapasie przyciski użycia są nieaktywne. Kliknij nagłówek **Ile** lub **Zioło**, aby sortować. Zastosowania wyłączone ze skrótów pozostają tylko opisem.

W trybach Woreczki, Lista, Efekty i Katalog działa wyszukiwanie (po nazwie zioła, efekcie lub nazwie grupy - np. `kac` znajdzie zarówno `+kac`, jak i `-kac`) i filtr efektu (jeden naraz - kliknięcie aktywnego zdejmuje filtr). W trybie Woreczki niepasujące zioła są przyciemnione, ale nadal można je przeciągać.

Przycisk **Kopiuj** kopiuje do schowka listę posiadanych ziół (w Katalogu również zioła z zerowym zapasem); strzałka obok oferuje też listę z działaniem i podział na woreczki. Przy aktywnym filtrze kopiowane jest tylko to, co do niego pasuje.

## Wyjmowanie ziół

| Komenda | Opis |
|---------|------|
| `/wezz ziolo` | Wyjmij jedną sztukę zioła z woreczków |
| `/wezz ziolo ilosc` | Wyjmij wskazaną liczbę zioła |
| `/zi akcja ziolo` | Wyjmij zioło i od razu wykonaj akcję |
| `/zi akcja ziolo ilosc` | Wyjmij wskazaną liczbę zioła i wykonaj akcję |
| `/z_akcja ziolo` | Alternatywa dla `/zi` - np. `/z_zjedz deliona` |
| `/z_akcja ziolo ilosc` | Alternatywa dla `/zi` z ilością - np. `/z_przyloz lawenda 3` |

## Kolejkowe stosowanie ziół

| Komenda | Opis |
|---------|------|
| `/zapl` | Otwórz widok **Kolejki** w oknie Zioła |
| `/zapl zme` | Zastosuj jedno kolejne zioło na zmęczenie (bez deliony) |
| `/zapl kon` | Zastosuj jedno kolejne zioło na kondycję |
| `/zapl man` | Zastosuj jedno kolejne zioło na manę |
| `/zapl! zme` / `/zapl! kon` / `/zapl! man` | Resetuj wybraną kolejkę do początku |
| `/zapl!` | Resetuj wszystkie trzy kolejki |

Każda kolejka ma osobny wskaźnik. Dostępne zioła są zawsze wyświetlane
alfabetycznie, z aktualną ilością i sposobem użycia; strzałka wyróżnia następne.
Po ostatnim ziole kolejka wraca do pierwszego. Wyczerpane zioła wypadają,
a po uzupełnieniu zapasu wracają na swoje miejsce. **Pomiń** przesuwa wskaźnik
bez pobierania zioła, a **Reset** wraca do początku. Przeliczenie woreczków nie
resetuje kolejności; zmiana postaci i przeładowanie klienta zaczynają ją od nowa.

Kolejka używa danych z `/ziola_buduj` oraz ustawionych komend przed i po użyciu
zioła. Nie wybiera zastosowań wyłączonych ze skrótów ani oznaczonych jako
trucizna. Podobnie jak `/zi`, wysyła pobranie i zastosowanie na podstawie licznika,
bez potwierdzania skuteczności odpowiedzią gry. Nie uruchamia automatycznej serii:
jedno wywołanie to jedna sztuka. Kolejne wywołanie podczas przygotowywania
poprzedniego jest odrzucane.

## Leczenie

Przy komunikacie o chorobie lub zatruciu (np. `Cierpisz na chorobe pluc.`) klient wypisuje listę ziół, którymi można się wyleczyć. Zioła, które masz w woreczkach, są zielone i klikalne - kliknięcie wysyła odpowiednią komendę `/zi`.

| Komenda | Opis |
|---------|------|
| `/leczenie` | Wyświetl listę wszystkich chorób i zapisanych na nie ziół |

> **Wskazówka:** Dostępność ziół jest sprawdzana na podstawie licznika woreczków, więc warto najpierw użyć `/ziola_buduj`.

## Zarządzanie woreczkami

| Komenda | Opis |
|---------|------|
| `/ziola_przepakuj from to` | Przepakuj zioła z woreczka `from` do woreczka `to` |
| `/ziola_daj cel ziolo` | Daj 1 sztukę zioła wskazanemu celowi |
| `/ziola_daj cel ziolo ilosc` | Daj wskazaną ilość zioła wskazanemu celowi |
| `/ziola_odloz_woreczek numer` | Odłóż woreczek (odbezpiecz, odtrocz, odłóż) |
| `/ziola_spakuj` | Włóż luźne zioła do swoich woreczków po kolei (co się nie zmieści, trafia do następnego), potem policz zioła od nowa |

Gdy woreczek się rozpruje („Nagle skórzany woreczek rozpruwa się.”), bind funkcyjny odkłada rozerwany woreczek i pakuje zioła do pozostałych jak `/ziola_spakuj`.

> **Wskazówka:** Cel można podać jako skrót (litera/numer z listy obiektów, jak w `/z`, `/zas`) albo jako imię członka drużyny.

## Dawanie ziół z okna woreczków

W oknie `/ziola` przycisk **Daj** włącza panel przekazywania ziół:

1. Wybierz cel z listy (wszystkie postacie obecne na lokacji; drużyna jest wyświetlana osobno, przycisk odświeżania obok).
2. Przeciągnij zioła z woreczków do panelu - shift+klik dzieli stos na pół, jeśli chcesz dać tylko część. Zaznaczone zioła (Ctrl+klik albo klik w nagłówek woreczka) trafiają tu wszystkie naraz.
3. Kliknięcie zioła w panelu odkłada je z powrotem do woreczka.
4. Przycisk **Daj** wyjmuje wszystkie zebrane zioła z woreczków i przekazuje je jedną komendą `daj`.

## Ustawienia

W ustawieniach skryptów można zdefiniować komendy wykonywane przed i po użyciu ziół. Wiele komend należy oddzielić średnikiem (`;`).

> Informacje o zliczonych ziołach są przechowywane w pamięci przeglądarki osobno dla każdej postaci.
