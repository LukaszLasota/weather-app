# Etap 4b: Dane z Polski — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** ostrzeżenia IMGW, stan rzek (IMGW) i jakość powietrza (model CAMS z Open-Meteo i stacje GIOŚ) na stronie miejsca i jako warstwy mapy. Wydanie `v2.2.0`.

**Architektura:** nowe moduły API `warnings`, `rivers`, `air` i `counties`. Ostrzeżenia i stany wody (po jednym zapytaniu do IMGW) trzyma w pamięci `HeldValue`: po 10 minutach odwiedzający czeka na nową listę. Zadanie w procesie API (`HourlyCollector`) co godzinę zapisuje w bazie stany wody, żeby było z czym porównać za dobę, i zbiera pomiary, które wymagają wielu zapytań (289 stacji GIOŚ, ok. 23 s). Powiat dla punktu liczy API z uproszczonych granic PRG, tych samych, które rysuje mapa.

**Stos:** bez nowych zależności. Granice przygotowuje jednorazowo `npx mapshaper` (przypięta wersja, poza `package.json`), wynik jest w repo.

**Spec:**
- [../master-plan.md](../master-plan.md): wiersz „4b Dane z Polski”, wymagania IMGW i GIOŚ, czasy cache.
- Decyzje z rozmowy 2026-12-23 (sekcja „Decyzje”).

## Global Constraints

- Obowiązuje wszystko z „Global Constraints” etapów 0–4a: gałąź z `main` i PR na każde zadanie, kod i commity po angielsku, **każdy merge wdraża na produkcję**, sekrety i dane serwera nigdy w repo.
- Zgoda Łukasza z 2026-12-23: commity, pushe, PR-y, merge i wydania w 4b i 4c bez pytania, z informacją; każde zadanie z pełnym gate'em, review Fable (`xhigh`) i CodeRabbita oraz sprawdzeniem produkcji.
- Tylko źródła bez klucza i konta, wyłącznie z backendu. Bez nieudokumentowanych API (`hydro-back.imgw.pl`, `meteo.imgw.pl`).
- IMGW: żadnych reklam i dwa obowiązkowe zdania, słowo w słowo: „Źródłem pochodzenia danych jest Instytut Meteorologii i Gospodarki Wodnej – Państwowy Instytut Badawczy” oraz „Dane Instytutu Meteorologii i Gospodarki Wodnej – Państwowego Instytutu Badawczego zostały przetworzone”. Są na stronie „Źródła danych” i krótko przy danych.
- Cache: ostrzeżenia i stany wody 10 min, pomiary GIOŚ 1 h, lista stacji GIOŚ 24 h, model powietrza 6 h (wpis ma 48 godzin prognozy), granice powiatów na stałe.
- Bez dodatkowej linii crona na serwerze: zbieranie co godzinę działa w procesie API.
- Powierzchnia dla ludzi: PL i EN, oba motywy, WCAG 2.1 AA, od 320 px; mapa nie może być jedyną drogą do danych; kolor nigdy sam (zawsze słowo albo liczba).
- `maplibre-gl` i granice powiatów tylko na `/map`; Lighthouse pozostałych stron bez zmian.

## Decyzje (rozmowa 2026-12-23)

- **Q1 Warstwy:** jedna naraz, przełącznik nad mapą: Pogoda, Ostrzeżenia, Powietrze, Rzeki; suwak godzin tylko przy Pogodzie.
- **Q2 Ostrzeżenia meteo:** na mapie kolor całych powiatów (żółty, pomarańczowy, czerwony według stopnia) i lista pod mapą.
- **Q3 Ostrzeżenia hydrologiczne:** tylko lista, bez rysowania.
- **Q4 Rzeki:** tylko wodowskazy ze stanem ostrzegawczym i alarmowym (600 z 913), kolor według stanu.
- **Q5 Strona miejsca:** powietrze z modelu dla każdego miejsca na świecie, obok pomiar najbliższej stacji GIOŚ do 10 km; rzeka z najbliższego wodowskazu do 20 km z odległością i strzałką „rośnie / opada” z ostatniej doby (pomiary co godzinę zapisywane u nas).
- **Q6 Ostrzeżenia poza mapą:** na górze strony miejsca i mały znak przy zapisanych miejscach na starcie.
- **Q7 Język:** po angielsku tłumaczymy nazwę zjawiska, stopień i godziny; opis zostaje po polsku z `lang="pl"`.
- **Q8 Powietrze na mapie:** stacje GIOŚ (pomiary), nie model.
- **Q9 Tryb pracy:** osobny PR na zadanie, bez pytania o zgodę, dokładnie.

Rozstrzygnięcia Claude'a (do korekty):
- **Powiat z granic zamiast z GeoNames (zmiana M3 z etapu 4a).** Skoro granice i tak są potrzebne na mapę, punkt w wielokącie jest dokładniejszy i nie wymaga zmian w bazie: na 6000 losowych miejscowości 99,1% zgodności z GeoNames, a w większości różnic to GeoNames nie ma kodu; dla miejscowości od 5 tys. mieszkańców 767 z 768 (Sulęcin ma w GeoNames pusty kod). Punkt poza wszystkimi powiatami, ale do 500 m od granicy, dostaje najbliższy (wybrzeże).
- **Ostrzeżenia hydrologiczne na stronie miejsca** według województwa (IMGW podaje obszar jako województwo i opis zlewni, a granic zlewni nie mamy), w karcie rzeki, z opisem obszaru. Znak na starcie tylko z ostrzeżeń meteo.
- **Trend rzeki:** różnica względem pomiaru sprzed ok. doby (najbliższy w oknie 20–28 h); od 5 cm strzałka w górę albo w dół z tekstem „O 12 cm wyżej/niżej niż dobę temu” (bez „rośnie”: porównujemy dwa pomiary, a woda mogła już zawrócić), mniej „prawie tyle samo”; brak pomiaru w oknie: bez strzałki.
- **Stare pomiary:** wodowskaz bez pomiaru z ostatnich 3 h i stacja bez indeksu są szare, „brak aktualnego pomiaru”, nigdy „stan zwykły” albo „bardzo dobry”.

## Fakty ze źródeł (sprawdzone 2026-12-23)

- `https://danepubliczne.imgw.pl/api/data/warningsmeteo`: lista `{id, nazwa_zdarzenia, stopien "1"–"3", prawdopodobienstwo, obowiazuje_od, obowiazuje_do, opublikowano, tresc, komentarz, biuro, teryt[]}` (kody powiatów, 4 cyfry); **bez ostrzeżeń to obiekt** `{"message":"Brak ostrzeżeń meteorologicznych"}`. Czas **polski** (`Sk20261121110027236` = 11:00 UTC, opublikowano 12:00). Prawdziwe przykłady z listopada i grudnia 2026 z archiwum Wayback są w testach.
- `…/warningshydro`: `{opublikowano, stopień, data_od, data_do, prawdopodobienstwo, numer, biuro, zdarzenie, przebieg, komentarz, obszary[{wojewodztwo, opis, kod_zlewni[]}]}`; stopień `-1` = susza, `data_do` `9999-12-31 23:59:59` = do odwołania; czas polski. Zjawiska z archiwum 2026: gwałtowne wzrosty stanów wody (1), wezbranie z przekroczeniem stanów ostrzegawczych (2) i alarmowych (3), susza hydrologiczna.
- `…/hydro`: 913 wodowskazów w jednej odpowiedzi (554 KB), wartości jako napisy albo `null`; 881 ma współrzędne, 587 oba stany; `wojewodztwo` puste u 314 (województwo liczymy z położenia). Czas pomiaru w **UTC** (o 14:38 UTC najnowszy pomiar 14:30), pomiary co 10 min, stan w cm.
- GIOŚ `https://api.gios.gov.pl/pjp-api/v1/rest/station/findAll?page=0&size=500` (289 stacji) i `…/aqindex/getIndex/<id>` (jedno zapytanie na stację, limit 1500/min; całość przy 6 naraz 23 s). Indeks 0–5 (bardzo dobry, dobry, umiarkowany, dostateczny, zły, bardzo zły); 79 z 289 stacji było bez indeksu (`null` albo „Brak indeksu”). Czas polski: GIOŚ podaje na stronie API, że bieżące dane są w czasie lokalnym, a tylko archiwalne w UTC+1 przez cały rok.
- Open-Meteo Air Quality `https://air-quality-api.open-meteo.com/v1/air-quality?current=european_aqi,pm10,pm2_5,nitrogen_dioxide,ozone`: siatka 0,1° w Europie, bez klucza, liczone do tego samego budżetu wywołań.
- Granice powiatów: PRG, WFS GUGiK (`ms:A02_Granice_powiatow`, 380 powiatów, 44 MB GML, „Brak opłat”); po uproszczeniu do 2% TopoJSON 272 KB (75 KB po gzip).

## Review Focus

1. **Źródło ostrzeżeń nie odpowiada:** strona mówi, że nie udało się sprawdzić ostrzeżeń, nigdy „brak ostrzeżeń”.
2. **Strefy czasowe:** ostrzeżenia i GIOŚ w czasie polskim, rzeki w UTC, także w dniu zmiany czasu; API zwraca zawsze UTC.
3. **Jeden zły wpis w odpowiedzi źródła** (nieznany stopień, brak pola): wypada tylko on, z wpisem w logu; gdy złe są wszystkie, to błąd źródła, a nie pusta lista.
4. **Brak świeżego pomiaru** (stacja bez indeksu, wodowskaz milczy): szary znacznik i „brak aktualnego pomiaru”.
5. **Miejsce poza Polską albo przy granicy:** bez polskich sekcji i bez zbędnych zapytań; powietrze z modelu działa wszędzie.

---

## Zadanie 1: API powiatów i ostrzeżeń

**Gałąź:** `feat/warnings-api`.

**Pliki:** `scripts/geodata/counties.mjs`, `packages/shared/data/counties.topo.json`, `packages/shared/src/{counties,warnings}.ts`, `apps/api/src/counties/`, `apps/api/src/imgw/`, `apps/api/src/warnings/`, `apps/api/test/{counties,warnings}.e2e-spec.ts`.

- [x] **Krok 1:** granice: skrypt pobiera PRG i zapisuje TopoJSON (2%, 3 miejsca po przecinku, `teryt`, `name`); test: 380 powiatów, 16 województw, żaden pusty.
- [x] **Krok 2:** `packages/shared/src/counties.ts`: `decodeCounties(topology): CountyArea[]`, `countyFinder(counties)` → `(lat, lon) => CountyArea | null` (z zapasem 500 m), `nearPoland(lat, lon): boolean` (prostokąt, żeby nie pytać o zagranicę), `VOIVODESHIPS` (kod → nazwa PL/EN); testy na znanych miejscach, granicy, wybrzeżu, Berlinie.
- [x] **Krok 3:** `GET /api/counties?lat=…,…&lon=…,…` (1–20 punktów, bo tyle jest zapisanych miejsc; bez średników, bo gubi je proxy) → `{ counties: ({code, name, voivodeship} | null)[] }`, `Cache-Control: public, max-age=86400`.
- [x] **Krok 4:** `packages/shared/src/warnings.ts`: `meteoWarningSchema`, `hydroWarningSchema`, `warningsResponseSchema`: `{ meteo: {fetchedAt, stale, warnings} | null, hydro: … | null }`, czasy w UTC, `to: null` = do odwołania, `level: null` = susza.
- [x] **Krok 5:** `ImgwClient` (limit czasu, kształt odpowiedzi, czas polski → UTC, pojedyncze złe wpisy pomijane z logiem), `WarningsService` (listy w pamięci procesu, `HeldValue`: świeże 10 min, potem odwiedzający czeka na nową, a stara, do 3 h, tylko gdy IMGW nie odpowiada; wygasłe ostrzeżenia odfiltrowane przy odczycie), `GET /api/warnings`; jedno źródło padło: jego część `null`; oba: 503, a gdy odpowiedzi nie da się odczytać, 502.
- [x] **Krok 6:** OpenAPI, `docs/api.md`, testy e2e tras; gate, Fable, PR, CI i CodeRabbit, merge, produkcja (PR #65, 2026-12-23).

## Zadanie 2: Ostrzeżenia na stronie miejsca i na starcie

**Gałąź:** `feat/place-warnings`.

- [x] **Krok 1:** `usePlaceWarnings` (jedna lista i jedno pytanie o powiaty na stronę, tylko dla punktów przy Polsce; ponownie po 10 min i po powrocie do karty, ukryta karta nie pyta; źle ustawiony zegar komputera poprawiany według czasu listy), `utils/warnings.ts`: ostrzeżenia dla powiatu, „obowiązuje teraz / od …”, kolejność (stopień, początek), nazwy zjawisk EN z powrotem do polskiej z `lang="pl"`; testy.
- [x] **Krok 2:** `PlaceWarnings` na górze strony miejsca: stopień słowem i kolorem, zjawisko, godziny w czasie miejsca, opis w rozwinięciu; błąd źródła i stara lista jako krótki komunikat; brak ostrzeżeń to też jedna linia („Brak ostrzeżeń… (powiat)”, zmiana wobec pierwszego planu: bez niej nie widać różnicy między „brak” a „nie sprawdzono”, a strona skacze). Zapisane miejsce ma ostrzeżenia także wtedy, gdy nie uda się pobrać samego miejsca. Bez przeskoku układu (CLS). Storybook, axe.
- [x] **Krok 3:** znak na `SavedPlaceCard` (ikona i tekst „Ostrzeżenie 2. stopnia: burze”), jedno zapytanie o wszystkie powiaty; nad kartami linia, gdy ostrzeżeń nie udało się sprawdzić albo lista jest stara.
- [x] **Krok 4:** strona „Źródła danych”: IMGW (oba zdania), GUGiK PRG; gate, przeglądarka, Fable, PR, merge, produkcja (PR #66, 2026-12-23).

## Zadanie 3: Rzeki

**Gałąź:** `feat/rivers`.

- [x] **Krok 1:** migracja: tabela `gauge_readings` (`gauge_id`, `measured_at`, `level_cm`; klucz główny z obu), pomiary starsze niż 3 dni usuwane.
- [x] **Krok 2:** `ImgwClient.gauges()`, `HourlyCollector` (tyka co 5 min, zbiera, gdy ostatnie udane zbieranie było ponad 58 min temu; błąd: kolejna próba przy następnym tyknięciu), `RiversService`: stan `normal | warning | alarm`, `change24h`; pomiar starszy niż 3 h to brak pomiaru (`reading: null`); lista krótsza niż 300 wodowskazów albo w dużej części nieczytelna to błąd źródła, nie nowa lista. Listy ostrzeżeń mają `complete`: gdy czegoś nie dało się odczytać, strona nie pisze „brak ostrzeżeń”.
- [x] **Krok 3:** `GET /api/rivers` (600 z oboma stanami) i `GET /api/rivers/nearest?lat&lon` (do 20 km, `gauge: null`, gdy nic bliżej).
- [x] **Krok 4:** `RiverCard` na stronie miejsca: rzeka, wodowskaz, odległość, stan w cm, progi, strzałka z tekstem, dopisek, że to podziałka wodowskazu, a nie głębokość; ostrzeżenia hydrologiczne województwa; otwarta strona pyta ponownie co 10 min (`usePointData`, wspólne z powietrzem); Storybook, axe.
- [x] **Krok 5:** dokumentacja, gate, Fable, PR, merge, produkcja 2026-12-23 (strzałki po dobie: sprawdzone 2026-12-24, zmianę ma 582 z 587 wodowskazów z pomiarem).

## Zadanie 4: Powietrze

**Gałąź:** `feat/air`.

- [x] **Krok 1:** `OpenMeteoClient.airQuality` (wspólny budżet), cache na oczko 0,1°: 6 h świeży i jeszcze 36 h przy awarii, bo wpis trzyma 48 godzin prognozy (mniej wywołań niż przy 1 h, a godzina i tak się zgadza); `GiosClient` (lista 24 h, indeksy co godzinę w `HourlyCollector`, 6 naraz; lista krótsza niż 150 stacji albo w dużej części nieczytelna jest odrzucana, zostaje poprzednia).
- [x] **Krok 2:** `GET /api/air?lat&lon` → `{ model | null, station | null }` (stacja z indeksem do 10 km) i `GET /api/air/stations`.
- [x] **Krok 3:** `AirCard`: wartość i słowo europejskiego indeksu, PM2,5, PM10, NO₂, O₃; obok pomiar stacji z odległością i godziną; podpis, co jest modelem, a co pomiarem; Storybook, axe.
- [x] **Krok 4:** „Źródła danych” (GIOŚ, CAMS), dokumentacja, gate, Fable, PR, merge, produkcja (PR #68, 2026-12-23).

## Zadanie 5: Warstwy mapy

**Gałąź:** `feat/map-layers`.

- [x] **Krok 1:** `MapLayerSwitch` (grupa przycisków radiowych) i `?layer=warnings|air|rivers`; suwak, znaczniki miast i tabela miast tylko przy Pogodzie.
- [x] **Krok 2:** ostrzeżenia: powiaty jako warstwa MapLibre pod etykietami, granice ładowane tylko przy tej warstwie; `WarningList` pod mapą (meteo i hydro, obszary, godziny).
- [x] **Krok 3:** powietrze i rzeki: punkty jako warstwa `circle` (289 i 600 przycisków HTML byłoby za ciężkie), legenda, kliknięcie otwiera panel stacji; `MapStationTable` z wyborem województwa jako wersja tekstowa i droga z klawiatury (nazwa otwiera panel).
- [x] **Krok 4:** stany ładowania i błędu każdej warstwy, zmiana motywu i języka; gate, przeglądarka, Fable, PR, merge, produkcja (PR #71, 2026-12-23).

## Zadanie 6: Testy e2e, audyt i wydanie `v2.2.0`

- [x] **Krok 1:** Playwright: ostrzeżenie na stronie miejsca i na starcie, awaria źródła, karty rzeki i powietrza, miejsce za granicą, każda warstwa mapy z klawiatury i axe.
- [x] **Krok 2:** audyt ręczny (klawiatura, 320 px, 200% tekstu, oba motywy), Lighthouse na produkcji. Poprawki po nim: strony bez biblioteki schematów (PR #73), stały układ podczas ładowania, tekst 200% na telefonie i świeża prognoza dla pierwszego gościa (PR #74).
- [x] **Krok 3:** README (dane z Polski, wyniki Lighthouse z datą, bez zrzutów), `docs/accessibility.md`, wersje `2.2.0`, etap 4b w `master-plan.md`.
- [x] **Krok 4:** gate, Fable, PR, merge, produkcja, tag `v2.2.0` i GitHub Release (PR #75, 2026-12-24).
