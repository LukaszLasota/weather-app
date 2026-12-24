# Etap 4c: Archiwum klimatu — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** dla 21 miast z mapy średnia temperatura rok po roku od 1940 z trendem i rekordy na stronie klimatu miasta oraz strona porównująca dwa miasta. Wydanie `v2.3.0`.

**Architektura:** nocne zadanie `climate-fill` (ta sama linia crona) najpierw pobiera archiwum miast partiami po 5 lat i zapisuje podsumowanie każdego roku w nowej tabeli `climate_years`; dopiero gdy archiwum jest pełne, wraca do norm kolejnych miejsc. API czyta tylko tabelę, więc odwiedzający nigdy nie czeka na źródło. Trend i rekordy liczy czysta funkcja z podsumowań lat.

**Stos:** bez nowych zależności (ECharts jest od etapu 3).

**Spec:**
- [../master-plan.md](../master-plan.md): wiersz „4c Archiwum klimatu”, „Klimat” w decyzjach.
- [../open-questions.md](../open-questions.md): N8 i N9.

## Global Constraints

- Obowiązuje wszystko z „Global Constraints” etapu 4b (zgoda N9, PR na zadanie, gate, Fable `xhigh`, CodeRabbit, sprawdzenie produkcji, PL i EN, oba motywy, WCAG 2.1 AA, od 320 px).
- Budżet: archiwum liczy się do puli klimatu (`CLIMATE_CEILINGS`: 150/min, 1500/h, 4000/dobę). Miasto to ok. 898 wywołań (4 zmienne, 18 zapytań), całość ok. 18 850. Na noc 3 miasta (ok. 2750), reszta puli zostaje dla odwiedzających; całość ok. tygodnia.
- Bez nowej linii crona i bez zmian na serwerze poza zwykłym deployem i migracją.
- Dane: ERA5 (`models=era5`), oczko 0,25° (`NORMALS_STEP`), strefa miejsca; tylko pełne lata.

## Rozstrzygnięcia Claude'a (do korekty)

- **Podsumowanie roku zamiast surowych dni:** w bazie jeden wiersz na oczko i rok (średnia, dzień najcieplejszy, najzimniejszy, najbardziej mokry z datami, suma opadu). 21 × 86 wierszy; surowe dni to 660 tys. wierszy bez zastosowania.
- **Ostatni pełny rok:** poprzedni rok od 10 stycznia (ERA5 ma ok. 5 dni opóźnienia). Dziś archiwum to 1940–2025, w styczniu 2027 samo dociągnie 2026 (ok. 220 wywołań na wszystkie miasta).
- **Trend:** regresja liniowa średnich rocznych, w °C na dekadę, i zdanie zrozumiałe bez statystyki: ostatnie 10 lat wobec średniej 1961–1990 (okres odniesienia WMO dla zmiany klimatu).
- **Miasto widać dopiero z kompletem lat** od 1940 do któregoś z dwóch ostatnich pełnych lat: 10 stycznia, zanim noc dociągnie nowy rok, miasto nie znika. Wcześniej: „Archiwum tego miasta jeszcze się pobiera”.
- **Uczciwy opis:** ERA5 to reanaliza oczka 0,25°, nie stacja: rekordy różnią się od stacyjnych, a lata 40. i 50. opierają się na mniejszej liczbie pomiarów.

## Review Focus

1. **Zadanie przerwane w połowie miasta** (budżet, restart, 429): następnej nocy zaczyna od brakujących lat, niczego nie pobiera drugi raz.
2. **Braki w danych** (np. opad 1940-01-01 to `null`): dzień wypada z rekordu, rok, w którym więcej niż 5 dni nie ma wartości, nie jest zapisywany, a miasto nie udaje kompletnego.
3. **Remis rekordu:** wygrywa najwcześniejsza data.
4. **Ujemne temperatury, °F i pusta różnica** w zdaniach o trendzie: „cieplej / chłodniej”, bez „-0,0”.
5. **Porównanie tego samego miasta, nieznanego id albo miasta bez archiwum** w adresie: strona mówi, co wybrać, nie pokazuje pustych wykresów.

---

## Zadanie 1: Pobieranie archiwum

**Gałąź:** `feat/climate-archive`. Idzie na produkcję jako pierwsze, żeby dane zbierały się w czasie prac nad widokiem.

**Pliki:** `apps/api/src/db/schema.ts` + migracja `0005_climate_years` (`IF NOT EXISTS`); `apps/api/src/climate/years.ts` (+ spec), `climate-years.store.ts` (+ int-spec), `archive-fill.ts` (+ spec), `apps/api/src/climate-fill.ts`, `open-meteo.client.ts` (+ spec), `docs/api.md`, `docs/deployment.md`.

**Interfejsy:**
- `summariseYear(year: number, days: readonly DailyValues[]): ClimateYear` (rzuca `IncompleteSeriesError`); `ClimateYear = { year, mean, warmest: Extreme, coldest: Extreme, wettest: Extreme, precipitation }`, `Extreme = { value, date }`; schemat w `packages/shared/src/climate-archive.ts`.
- `lastFullYear(now: Date): number`; `ARCHIVE_FROM = 1940`.
- `ClimateYearsStore.years(cell): Promise<ClimateYear[]>`, `.save(cell, years)` (idempotentne, `ON DUPLICATE KEY UPDATE`).
- `OpenMeteoClient.archiveDaily(lat, lon, start, end, fields = CLIMATE_DAILY_FIELDS)`; archiwum prosi o 4 zmienne bez śniegu.
- `fillArchive(archive, store, cells, lastYear, maxCalls = NIGHT_ARCHIVE_CALLS): Promise<ArchiveResult>`; czekanie na budżet i ponowienie próby są w `PatientArchive`, wspólnym z normami.

- [x] **Krok 1:** test i `summariseYear`: rok przestępny, `null` w opadzie, remis, ponad 5 dni braków → `IncompleteSeriesError`.
- [x] **Krok 2:** tabela, migracja i store z testem na bazie (zapis dwa razy, odczyt po roku rosnąco).
- [x] **Krok 3:** `fillArchive`: brakujące lata w partiach do 5, miasto po mieście w kolejności `MAP_CITIES`; testy: wznowienie od środka, zamknięty budżet kończy bez błędu, zły rok nie blokuje następnych miast, limit na noc.
- [x] **Krok 4:** `climate-fill`: najpierw archiwum, potem normy z tego, co zostało z 2800 wywołań nocy; jedna linia w logu z liczbą miast.
- [x] **Krok 5:** lokalnie jedno prawdziwe miasto w kontenerze; gate, Fable, PR, merge, produkcja (migracja) (PR #69, 2026-12-23); po pierwszej nocy gotowe trzy miasta: Warszawa, Kraków, Wrocław.

## Zadanie 2: API i strona klimatu miasta

**Gałąź:** `feat/climate-archive-page`.

**Interfejsy:**
- `GET /api/climate/archive` → `{ cities: [{ id, ready }] }`; `GET /api/climate/archive/:id` → `{ status: 'ready', cell, period, years: ClimateYear[], trend: { perDecade, reference, recent }, records: { warmest, coldest, wettest, warmestYear, coldestYear } } | { status: 'pending', years, of }`; nieznane id → 404 `place_not_found`.
- `archiveTrend(years)`, `archiveRecords(years)` w `apps/api/src/climate/archive-summary.ts`.

- [x] **Krok 1:** API z testami (gotowe, w toku, 404, awaria bazy 503, `Cache-Control`: doba dla gotowych, 10 min dla pozostałych), `docs/api.md`.
- [x] **Krok 2:** `ClimateYears` (wykres ECharts: średnie lat i linia trendu, zdanie z trendem, tabela pod wykresem) i `ClimateArchiveRecords`; tylko dla miejsc z `MAP_CITIES`; odróżnić od „Rekordy dla {data}”.
- [x] **Krok 3:** stany: pobieranie, błąd, brak; Storybook, axe, CLS; gate, Fable, PR, merge, produkcja (PR #70, 2026-12-23).

## Zadanie 3: Porównanie dwóch miast

**Gałąź:** `feat/climate-compare`.

- [x] **Krok 1:** `pages/climate.vue` → `pages/climate/index.vue` (adres bez zmian), nowa `pages/climate/compare.vue` z `?a=<id>&b=<id>`; wybór z 21 miast (`<select>`), miasta bez archiwum oznaczone.
- [x] **Krok 2:** jeden wykres z dwiema liniami (różne kolory i kreski, legenda), tabela rekordów obok siebie, zdanie „W … jest średnio o … cieplej niż w …”.
- [x] **Krok 3:** odnośniki ze strony „Klimat” i ze strony klimatu miasta; e2e (wybór, link, stan bez archiwum), axe, klawiatura, 320 px.
- [x] **Krok 4:** gate, Fable, PR, merge, produkcja (PR #72, 2026-12-24).

## Zadanie 4: Wydanie `v2.3.0`

- [x] **Krok 0** (PR #76, 2026-12-24): angielska strona miasta z mapy przeskakiwała przy ładowaniu na komputerze (CLS 0,36, teraz 0,03: aplikacja zna położenie 21 miast); prognoza i klimat nie czekają na nazwę miejsca, a kod wykresów ładuje się przy zbliżeniu. Znane ograniczenie: angielska strona innego polskiego miejsca, otwarta pierwszy raz, nadal się przesuwa. Szkielet zdania w `compare.vue` ma wysokość zdania.
- [x] **Krok 1:** audyt ręczny, Lighthouse na produkcji, README, `docs/accessibility.md`, wersje, `master-plan.md` („Źródła danych” opisują archiwum od zadania 2).
- [x] **Krok 2:** gate, Fable, PR, merge, produkcja, tag i GitHub Release (2026-12-24, nie czekając na komplet miast; gotowe tego dnia: Warszawa, Kraków, Wrocław).
