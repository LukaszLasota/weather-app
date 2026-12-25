# Etap 5b: Pulpit — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** osobna strona „Pulpit”, na której każdy układa własne kafelki (rodzaj danych i miejsce); układ zostaje w przeglądarce, a po zalogowaniu jest na koncie i na wszystkich urządzeniach. Wydanie `v2.5.0`.

**Architektura:** układ to jedna lista kafelków `{ kind, size, place }`. Gość ma ją w `localStorage`, konto w nowej kolumnie `account_data.dashboard`, a synchronizuje ją mechanizm z 5a (ta sama wersja, ten sam zapis). Kafelki biorą dane z tych samych tras API co strona miejsca. API dostaje jedną kolumnę i jedno pole, żadnej nowej trasy.

**Stos:** bez nowych pakietów. Przeciąganie na Pointer Events, okno dodawania na Reka UI (`Dialog`), którą już mamy.

**Spec:**
- [../open-questions.md](../open-questions.md): sekcja „Plan etapu 5”, S5, S6, S12–S15.
- Makiety: https://claude.ai/artifact/DUydnHSwC4VsaMcYJzQ6kp, rząd „Etap 5b — Pulpit” (osiem ekranów). **Czekają na akceptację razem z tym planem.**

## Global Constraints

- Obowiązuje wszystko z „Global Constraints” etapów 0–5a: gałąź z `main` i PR na każde zadanie, kod i commity po angielsku, **każdy merge wdraża na produkcję**, sekrety i dane serwera nigdy w repo, czacie, logach ani PR-ach.
- Zgoda Łukasza z 2026-12-24 obejmuje commity, pushe, PR-y, merge i wydanie `v2.5.0` bez pytania, z informacją. Nowe pakiety i zmiany na serwerze poza zwykłym wdrożeniem wymagają zgody; ten plan ich nie potrzebuje.
- Strona główna i tryb gościa działają bez zmian; gość nie wysyła żadnego zapytania o konto.
- Najwyżej 12 kafelków (`MAX_TILES`), to samo miejsce z tym samym rodzajem tylko raz.
- Do adresów, logów i zdarzeń nie trafia nic nowego o osobie; „moja lokalizacja” nie może być miejscem kafelka, bo współrzędne trafiłyby na konto.
- Migracja tylko dodaje kolumnę, która może być pusta: powrót do API 2.4.2 działa bez zmian w bazie.
- PL i EN, oba motywy, WCAG 2.1 AA, od 320 px; Lighthouse pozostałych stron bez zmian, strona pulpitu jak reszta.

## Decyzje (rozmowa 2026-12-24)

- **Q12:** osobna strona „Pulpit” w menu, strona główna bez zmian.
- **Q13:** osiem rodzajów: teraz, 48 godzin, kilka dni, na tle normy, powietrze, ostrzeżenia, rzeka, klimat od 1940; każdy z wybranym miejscem, najwyżej 12.
- **Q14:** kolejność i rozmiar (mały, szeroki), bez dowolnych pozycji; mysz i palec przeciąganiem, klawiatura przyciskami.
- **Q15:** pulpit gościa przechodzi na konto, jeśli konto nie ma swojego; inaczej wygrywa konto.

Rozstrzygnięcia Claude'a (do korekty):
- **Menu:** piąta pozycja nie mieści się w jednym rzędzie na telefonie i tablecie (pomiar niżej), a nagłówek urósłby o 48–56 px na każdej stronie. Dlatego **poniżej szerokości komputera znika słowo „Start”**; na stronę główną prowadzi logo, jak dotąd. Na komputerze menu ma wszystkie pozycje.
- **Kafelek pamięta całe miejsce** (nazwy i współrzędne), nie odnośnik do „Moich miejsc”: usunięcie miejsca z listy nie psuje pulpitu, a pulpit nie zajmuje miejsc na liście.
- **Układ jest jedną wartością.** Gdy zmienił się na dwóch urządzeniach naraz, zostaje ten z urządzenia, które zapisuje później. Bez łączenia kafelek po kafelku: wynik byłby układem, którego nikt nie ustawił. Nazwa miejsca poznana w drugim języku nie liczy się jako zmiana układu.
- **Zmiana układu ma osobny tryb** („Zmień układ” → „Gotowe”), żeby zwykłe przewijanie na telefonie niczego nie przesuwało. Każda zmiana zapisuje się od razu; usunięcie nie pyta, ale ma „Cofnij”.
- **Przeciąga się za uchwyt**, także myszą. Obok są przyciski: wcześniej, dalej, rozmiar, zmień, usuń.
- **Pierwsze wejście:** gotowy układ sześciu kafelków dla pierwszego zapisanego albo ostatnio oglądanego miejsca, albo dodawanie od zera. Poza Polską bez ostrzeżeń.
- **Siatka:** 4 kolumny na komputerze (mały 1, szeroki 2), 2 na tablecie, 1 na telefonie. Luk nie wypełniamy kafelkami z dalszych miejsc, żeby kolejność na ekranie i dla czytnika była ta sama.
- **Ostrzeżenia i rzeka** tylko dla miejsc przy Polsce, **klimat od 1940** tylko dla 21 miast z mapy; okno mówi to wprost i nie pozwala wybrać innego miejsca.

## Fakty (sprawdzone 2026-12-25)

- Menu z piątą pozycją (pomiar na produkcji): po polsku nagłówek rośnie ze 177 do 225 px przy 375, 390 i 412 px i z 65 do 121 px przy 768; po angielsku także przy 820 i 1024. Bez „Start” i z ciaśniejszymi odstępami powinien zostać w obecnej wysokości od 360 px; pilnuje tego test (zadanie 5).
- `useForecast` pyta raz i nie odświeża otwartej strony; `useApiData` (powietrze, rzeka) i `useWarnings` odświeżają co 10 minut, gdy karta jest widoczna. `useClimate` też pyta raz.
- `usePlaceWarnings(points)` obsługuje do 20 punktów jednym zapytaniem, więc wszystkie kafelki ostrzeżeń i rzek mogą mieć wspólne.
- Limity API na klienta: 60 zapytań na minutę, w tym najwyżej 10 miejsc nowych dla cache na minutę. Dwanaście kafelków to w najgorszym razie około 14 zapytań, ale przy 12 miejscach, których nikt wcześniej nie oglądał, dwa dostaną 429 z `Retry-After`. Norma dla nowego oczka: 2 na minutę, 3 na godzinę.
- `usePlaceName` pyta o nazwę tylko dla miejsc z listy i ostatnio oglądanego; trzeba dodać miejsca pulpitu.
- Serwer pomija nieznane pola zapisu, a `db.update().set()` pomija pola `undefined`: zapis bez `dashboard` zostawia kolumnę bez zmian.
- Vue przenosi elementy w DOM, a przeniesiony element traci fokus; przycisk, który staje się `disabled`, też.

## Ryzyka

- **Karta otwarta przed wdrożeniem** zapisuje konto bez pola `dashboard`. Serwer musi wtedy zostawić układ bez zmian, a nie go wyczyścić (test w zadaniu 1).
- **Powrót do API 2.4.2:** odpowiedź bez pola `dashboard`. Front trzyma wtedy układ tylko w przeglądarce i go nie wysyła; nie może uznać tego za pusty pulpit na koncie (test w zadaniu 2).
- **Własne przeciąganie** jest najtrudniejszą częścią: telefon, przewijanie przy krawędzi, przerwany gest. Przyciski robią to samo, więc bez przeciągania pulpit nadal jest w pełni używalny.
- **Dwanaście kafelków z wykresami** na słabym telefonie: ECharts ładuje się tylko dla szerokiego kafelka „48 godzin” i dopiero, gdy jest blisko ekranu; klimat to lekki własny SVG.

## Review Focus

1. **Zalogowany na nowym urządzeniu:** dopóki nie przyjdą dane konta, widać wczytywanie, nigdy „Ułóż własny pulpit”; pusty układ nowego urządzenia nie kasuje układu na koncie.
2. **Dwa urządzenia albo dwie karty naraz:** poznana nazwa miejsca nie nadpisuje nowszego układu z drugiego urządzenia; „Cofnij” nie przywraca kafelka, który już jest, ani trzynastego.
3. **Strona otwarta cały dzień i przez północ:** dane się odświeżają, „dziś” to dzisiejszy dzień miejsca, a stare dane są podpisane godziną.
4. **Jedno źródło nie działa albo przyszedł limit 429:** psuje się tylko ten kafelek, mówi co się stało i sam próbuje ponownie po czasie z `Retry-After`; ostrzeżeń nieudanych do sprawdzenia nie wolno pokazać jako „brak”.
5. **Przerwany gest** (Esc, telefon dzwoni, drugi palec, obrót ekranu): układ wraca do stanu sprzed przeciągania i nic się nie zapisuje.

---

## Zadanie 1: Układ na koncie (API)

**Gałąź:** `feat/dashboard-data`.

**Pliki:** `packages/shared/src/{dashboard,dashboard.test}.ts` (nowe, bez Zoda), `packages/shared/src/{account,limits,index}.ts`, `apps/api/src/db/schema.ts`, `apps/api/drizzle/0010_account_dashboard.sql`, `apps/api/src/auth/{account-store,account.controller}.ts`, `apps/api/src/auth/account-data.int-spec.ts`, `docs/api.md`.

**Daje:** `TILE_KINDS = ['now','hours','days','normal','air','warnings','river','climate']`, `TILE_SIZES = ['small','wide']`, `interface DashboardTile { kind; size; place: SavedPlace }`, `tileKey(tile): string` (`kind:place.id`, to też tożsamość kafelka), `canShow(kind, place): boolean` (`nearPoland` dla ostrzeżeń i rzeki, `MAP_CITIES` dla klimatu), `MAX_TILES = 12`; `AccountData['dashboard']: DashboardTile[] | null`, `AccountSave['dashboard']?: DashboardTile[] | null`, to samo w eksporcie.

- [ ] **Krok 1:** `dashboard.ts` i testy: klucz, `canShow` dla Krakowa, Berlina, Lizbony i miasta spoza mapy.
- [ ] **Krok 2:** schematy: najwyżej 12 kafelków, każdy klucz raz, znany rodzaj i rozmiar; miejsca, których `canShow` nie dopuszcza, API przyjmuje (lista miast może się zmienić, kafelek sam mówi, że danych nie ma). Testy schematów, także zapisu bez pola.
- [ ] **Krok 3:** migracja `ALTER TABLE account_data ADD dashboard json` (pusta dozwolona), `AccountStore.read/write/exportOf`. Testy na bazie: zapis i odczyt; zapis bez pola zostawia układ; `null` i `[]` to dwie różne wartości; konflikt wersji oddaje układ w `current`; usunięcie konta usuwa układ; wiersz sprzed migracji czyta się z `dashboard: null`.
- [ ] **Krok 4:** OpenAPI, `docs/api.md`; pełny gate, Fable, PR, CI i CodeRabbit, merge, produkcja (kolumna jest, `/api/status` w porządku, zapis starego frontu działa).

## Zadanie 2: Układ w przeglądarce i synchronizacja

**Gałąź:** `feat/dashboard-sync`.

**Pliki:** `apps/web/app/stores/{dashboard,account,account-sync,places}.ts`, `apps/web/app/utils/account-sync.ts`, `apps/web/app/composables/usePlaceName.ts`, `apps/web/app/components/account/AccountNotice.vue`, ich testy.

**Daje:** `useDashboardStore()`: `tiles: DashboardTile[] | null` (`null`: nigdy nie ułożony), `add(tile): 'added' | 'exists' | 'full'`, `change(key, tile): 'changed' | 'exists' | 'missing'`, `move(key, to)`, `resize(key, size)`, `remove(key): { tile, index } | null`, `restore(removed): boolean`, `setName`, `replace`, `clear`, `reread`; `readDashboard(value): DashboardTile[] | null`; `starterTiles(place): DashboardTile[]`; `mergeDashboards(base, local, remote)`.

- [ ] **Krok 1:** store z kluczem `weatherhub:dashboard:v1`, czytany pobłażliwie jak lista miejsc (zły wpis wypada, reszta zostaje, powtórki i nadmiar ponad 12 odcięte), `reread()` przed każdą zmianą. Testy każdej operacji, także z drugą kartą w tle.
- [ ] **Krok 2:** `mergeDashboards` w `utils/account-sync.ts`, porównanie bez nazw (`kind`, `size`, `place.id`, kolejność). Testy, każdy osobno: zmienione tylko tu; tylko na koncie; w obu (wygrywa lokalne); poznana tylko nazwa (układ z konta, nazwa zostaje); pierwsze logowanie z pustym, z `null` i z innym układem na koncie; lokalne `null` nigdy nie wygrywa; odpowiedź bez pola (nic się nie zmienia i nic nie jest wysyłane).
- [ ] **Krok 3:** `Content`, `Shared`, `Save`, `sameContent`, `confirm`, `receive`, `nextSave` obejmują układ; znacznik konta sprzed 2.5.0 (bez pola, także z czekającym zapisem) czyta się dalej. `forget()` czyści układ, obserwator wysyła zmianę po sekundzie jak dziś.
- [ ] **Krok 4:** komunikat „Na Twoim koncie jest już pulpit, więc pokazujemy ten z konta zamiast układu z tej przeglądarki”, tylko gdy układ gościa naprawdę przepadł i był inny.
- [ ] **Krok 5:** `usePlaceName` i `places.remember` uczą nazw i współrzędnych także miejsca pulpitu; jedno pytanie o nazwę na miejsce, choćby miało osiem kafelków.
- [ ] **Krok 6:** gate, Fable, PR, merge, produkcja (synchronizacja miejsc działa jak przedtem; pulpitu jeszcze nie widać).

## Zadanie 3: Strona i kafelki

**Gałąź:** `feat/dashboard-page`. Strona działa pod `/pl/dashboard/` i `/en/dashboard/`, ale nic jeszcze do niej nie prowadzi, więc `nuxt generate` sam jej nie znajdzie: do zadania 5 jest wpisana w `nitro.prerender.routes` (test: oba pliki są w `.output/public`).

**Pliki:** `apps/web/app/pages/dashboard.vue`, `apps/web/app/components/dashboard/{DashboardBoard,DashboardTile,DashboardStart,TileNow,TileHours,TileDays,TileNormal,TileAir,TileWarnings,TileRiver,TileClimate,TileState}.vue`, `apps/web/app/composables/{useForecast,useClimate}.ts`, `apps/web/nuxt.config.ts`, `apps/web/app/assets/css/main.css`, `apps/web/i18n/locales/{pl,en}.json`, testy, Storybook, `apps/web/e2e/tests/dashboard.e2e.ts`.

- [ ] **Krok 1:** `useForecast(point, { refresh: true })` i to samo w `useClimate`: ponownie co 10 minut (klimat co godzinę), gdy karta jest widoczna, i po powrocie do niej; nieudana próba zostawia stare dane z ich godziną; 429 czeka tyle, ile mówi `Retry-After`. Strona główna i strona miejsca bez zmian. Testy ze sztucznym zegarem.
- [ ] **Krok 2:** `DashboardTile`: nagłówek z rodzajem i miejscem jako link do strony miejsca (klimat od 1940: do strony klimatu), rozmiar, jeden wspólny `TileState` na wczytywanie, błąd z „Spróbuj ponownie” i brak danych.
- [ ] **Krok 3:** osiem kafelków w dwóch rozmiarach, dokładnie jak na makiecie „Osiem rodzajów, dwa rozmiary”, z istniejących części (`WeatherIcon`, `ClimateBand`, `RiverScale`, `WarningName`, `LazyHourlyChart`, funkcje z `utils/`). Co da się wydzielić z kart strony miejsca, wydzielamy, zamiast kopiować. Testy komponentów: oba rozmiary, każdy stan, jednostki, brak pomiaru, miejsce za granicą, norma w przygotowaniu.
- [ ] **Krok 4:** `DashboardBoard`: siatka 4, 2 i 1 kolumna; jedno `usePlaceWarnings` na stronę; pokazuje „8 z 12 kafelków · układ zapisany na Twoim koncie” albo „w tej przeglądarce”.
- [ ] **Krok 5:** `DashboardStart` (pierwsze wejście) i wczytywanie: do końca hydracji i, u zalogowanego bez lokalnego układu, do pierwszej odpowiedzi konta widać puste kafelki. Bez przeskoku układu (CLS poniżej 0,05 w teście e2e).
- [ ] **Krok 6:** Storybook, axe w obu motywach, e2e na podstawionych źródłach: gotowy układ, przeładowanie strony, jedno źródło nie działa, strona po północy (sztuczny zegar), 320 px bez przewijania w bok.
- [ ] **Krok 7:** gate, Fable, PR, merge, produkcja (oba języki, prawdziwe dane, liczba zapytań na wejście).

## Zadanie 4: Układanie

**Gałąź:** `feat/dashboard-edit`.

**Pliki:** `apps/web/app/components/dashboard/{TileTools,TileDialog}.vue`, `apps/web/app/components/search/PlaceSearch.vue`, `apps/web/app/composables/useTileDrag.ts`, `apps/web/app/utils/tile-drag.ts`, testy, e2e.

- [ ] **Krok 1:** tryb zmiany z paskiem na każdym kafelku: uchwyt, wcześniej, dalej, rozmiar, zmień, usuń; przyciski co najmniej 44 px, nazwa każdego z nazwą kafelka. Po przesunięciu fokus zostaje na tym samym przycisku, a na skraju przycisk jest `aria-disabled`, nie `disabled`. Czytnik słyszy „Teraz, Kraków: miejsce 3 z 8”.
- [ ] **Krok 2:** „Cofnij” po usunięciu (fokus przechodzi na nie), znika przy następnej zmianie i po „Gotowe”.
- [ ] **Krok 3:** `PlaceSearch` dostaje tryb wyboru (`@pick` zamiast przejścia na stronę). `TileDialog`: rodzaj, miejsce (zapisane, ostatnio oglądane albo wyszukane), rozmiar; na telefonie na cały ekran. Miejsca niedozwolone dla rodzaju są wyłączone, z wyjaśnieniem; powtórka i trzynasty kafelek dają komunikat w oknie. Ta sama forma zmienia istniejący kafelek. Po zamknięciu fokus wraca tam, skąd okno otwarto, a po dodaniu przechodzi na nowy kafelek.
- [ ] **Krok 4:** `tile-drag.ts` (czysta funkcja: prostokąty kafelków i punkt → nowe miejsce; kolejność zmienia się dopiero po wejściu na inny kafelek niż ostatnio, więc nic nie drga) i `useTileDrag`: próg 5 px, `setPointerCapture`, `touch-action: none` tylko na uchwycie, przewijanie strony przy górnej i dolnej krawędzi, zapis dopiero po puszczeniu, Esc i `pointercancel` cofają. Przy `prefers-reduced-motion` bez animacji.
- [ ] **Krok 5:** e2e: cały pulpit ułożony samą klawiaturą; przeciąganie myszą i palcem (projekt `phone`), także za krawędź ekranu; Esc w trakcie; dwie karty; dwa urządzenia na jednym koncie; wylogowanie czyści pulpit; pulpit gościa po zalogowaniu na konto puste i na konto z układem; axe w trybie zmiany i w oknie.
- [ ] **Krok 6:** gate, Fable, DeepSeek nie (bez zmian w API), PR, merge, produkcja.

## Zadanie 5: Menu, dokumenty i wydanie `v2.5.0`

**Gałąź:** `feat/dashboard-menu`.

- [ ] **Krok 1:** „Pulpit” / „Dashboard” w menu po „Start”; poniżej `lg` bez „Start” i z ciaśniejszymi odstępami; „Data sources” po angielsku dopiero tam, gdzie się mieści. Test e2e: wysokość nagłówka przy 360, 375, 390, 412, 768, 820, 1024 i 1280 px w obu językach nie większa niż dziś, z ostatnio oglądanym miejscem i bez.
- [ ] **Krok 2:** strona Prywatność (układ w przeglądarce i na koncie, w pobranym pliku; data zmiany), strona konta (co się synchronizuje), README (jedno zdanie, bez zdjęć), `docs/accessibility.md`, strona Źródła danych bez zmian.
- [ ] **Krok 3:** Lighthouse na telefonie i komputerze (mediana z 3): pulpit z ośmioma kafelkami, start, strona miejsca i mapa bez regresu; audyt WCAG 2.1 AA strony, trybu zmiany i okna.
- [ ] **Krok 4:** gate, Fable, PR, merge, produkcja: menu, pulpit gościa, a synchronizacja na koncie testowym lokalnie (na produkcji konto ma tylko Łukasz).
- [ ] **Krok 5:** tag i GitHub Release `v2.5.0`, `master-plan.md`, `open-questions.md`, pamięć projektu.

## Poza zakresem

Kilka pulpitów na jednym koncie, udostępnianie pulpitu, dowolne pozycje i wysokości, kafelek „moja lokalizacja”, powiadomienia, pulpit jako strona startowa, porównanie miast jako kafelek.
