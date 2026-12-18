# Etap 1: Backend, rdzeń — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** API zwraca prognozę i wyniki wyszukiwania miejsc z Open-Meteo, z cache w bazie, budżetem wywołań, limitem zapytań na IP, dokumentacją OpenAPI, logami JSON i stroną stanu `/api/status`.

**Architektura:** front pyta tylko nasze API (`/api/places/search`, `/api/forecast`). API sprawdza cache w bazie (tabela `cache_entries` za interfejsem `CacheStore`) i dopiero przy jego braku pyta Open-Meteo, licząc koszt każdego wywołania w tabeli budżetu. Schematy zapytań i odpowiedzi są w Zod 4 w `packages/shared`, więc front w etapie 2 użyje tych samych typów.

**Stos:** NestJS 12 (Express), Zod 4.6 (`StandardSchemaValidationPipe` z `@nestjs/common`), Drizzle 0.45 + drizzle-kit 0.31 (MariaDB 10.6), `@nestjs/swagger` 12, `@nestjs/throttler` 6.8, wbudowany `fetch` z Node 24, Vitest + supertest.

**Spec:** [../master-plan.md](../master-plan.md): wiersz „1 Backend: rdzeń”, wiersz „Budżet wywołań” w „Decyzjach podjętych”, „Strategia cache” w „Ustaleniach technicznych”. Decyzje Q1–Q9 i „skalowanie bez Redisa” z rozmowy 2026-12-17 są w sekcji „Decyzje” niżej.

## Global Constraints

- Wszystko z „Global Constraints” planu etapu 0 obowiązuje dalej: Node ≥ 24.15, TypeScript 6.0.x, ESM z importami `.js`, sekrety i dane serwera nigdy w repo, gałąź z `main` i PR na każde zadanie, kod i commity po angielsku, pytanie przed instalacją, pushem i PR-em.
- Open-Meteo bez klucza, tylko użycie niekomercyjne, podpis CC BY 4.0 (pokazuje go front w etapie 2).
- Limity Open-Meteo (2026-12-17): 600 na minutę, 5000 na godzinę, 10 000 na dzień, 300 000 na miesiąc, liczone per IP, a IP hostingu jest wspólne z innymi kontami.
- Nasze progi to 50% limitów: **300 na minutę, 2500 na godzinę, 5000 na dzień, 150 000 na miesiąc**, liczone w kosztach z nagłówka `X-RateLimit-Cost` (koszt bywa ułamkowy).
- Siatka cache: współrzędne zaokrąglone do **0,1°** (prognoza).
- Czas ważności: bieżące warunki **15 min**, prognoza **1 h**, wyszukiwanie miejsc **30 dni**.
- Jednostki zawsze metryczne (°C, km/h, mm, hPa); przelicza front.
- Throttler: **60 zapytań na minutę na IP** dla endpointów, które mogą pytać źródło, i osobno limit **nowych miejsc na IP: 10 na minutę, 100 na godzinę, 300 na dobę** (tylko pobrania ze źródła kosztują budżet).
- Migracje tylko dodające (nowe tabele i kolumny z wartością domyślną), bo automatyczne wycofanie deployu nie cofa bazy. Na MariaDB `int().autoincrement()` zamiast `serial()`, bez zmiany nazw kolumn (otwarte błędy drizzle-kit #3333, #5404).
- Proces na produkcji ma `--max-old-space-size=128`, a watchdog restartuje go powyżej 256 MB RSS.
- Bez Redisa i bez `@nestjs/cache-manager`: cache w bazie za interfejsem `CacheStore`, który da się później podmienić.
- Nowe zależności (instalacja za zgodą Łukasza): `zod` (shared i api), `@nestjs/swagger`, `@nestjs/throttler`, `drizzle-kit` (dev).

## Decyzje (rozmowa 2026-12-17, Q1–Q9)

- **Q1 Walidacja:** Zod 4 w `packages/shared`, typy z `z.infer`. W API wbudowany `StandardSchemaValidationPipe` (NestJS 12), bez `nestjs-zod` (nie wspiera jeszcze NestJS 12).
- **Q2 Dokumentacja:** `@nestjs/swagger` 12, schematy komponentów z `z.toJSONSchema(..., { target: 'openapi-3.0' })`. Swagger UI pod `/api/docs`, JSON pod `/api/docs-json`, publicznie także na produkcji.
- **Q3 Cache:** własny `CachedFetcher` nad interfejsem `CacheStore`, implementacja `DbCacheStore` (Drizzle). Nieświeże dane oddawane od razu z odświeżaniem w tle, jedno zapytanie do źródła na klucz naraz (w pamięci procesu).
- **Q4 Migracje:** drizzle-kit generuje pliki SQL do `apps/api/drizzle/` (przeglądane w PR). Na produkcji `remote.sh deploy` uruchamia `dist/migrate.js` nowego wydania przed podmianą; błąd migracji zostawia działające stare wydanie.
- **Q5 Budżet:** progi z „Global Constraints”. Odpowiedź 429 od źródła blokuje wywołania do końca okna, którego dotyczy (szczegóły w zadaniu 5).
- **Q6 Endpointy:** `GET /api/places/search?q=&lang=pl|en` i `GET /api/forecast?lat=&lon=`. Prognoza to dwa wpisy cache (bieżące 15 min, prognoza 1 h) złożone w jedną odpowiedź.
- **Q7 Throttler:** IP klienta to ostatnia wartość `X-Forwarded-For` (dopisuje ją Apache), gdy połączenie przyszło z loopbacka; w przeciwnym razie adres gniazda. Inne konta na serwerze mogą ten nagłówek podrobić, więc służy wyłącznie do limitowania, nigdy do uprawnień.
- **Q8:** odświeżanie popularnych miejsc z crona przechodzi do etapu 4 (z kolejką). W etapie 1 dane odświeżają się tylko przy zapytaniu.
- **Q9 Testy:** próg pokrycia 80% linii w `apps/api` i `packages/shared`. Klient Open-Meteo testowany na nagranych odpowiedziach, bez sieci. Pomiar pamięci pod obciążeniem (odłożony z etapu 0, Q5) w zadaniu 11; pokrycie API liczone z testów `unit` i `int` razem.
- **Obserwowalność (rozmowa 2026-12-17):** logi JSON z identyfikatorem zapytania i wynikiem cache, liczniki w pamięci i `GET /api/status` ze stanem cache, źródła i budżetu (zadanie 10).
- **Skalowanie bez Redisa:** interfejs `CacheStore`, nagłówki `Cache-Control` (Express dokłada słaby `ETag` sam) i sekcja „Scaling” w README: CDN, Redis, wiele instancji, własne pobieranie modeli pogodowych i kiedy każdy krok ma sens.

## Decyzje Claude'a w tym planie (do korekty)

- Klucze cache z wersją kształtu: `current:v1:<lat>:<lon>`, `forecast:v1:<lat>:<lon>`, `search:v1:<lang>:<q>` (`q` po `trim`, zwinięciu spacji, NFC i `toLowerCase`). Zmiana kształtu danych to nowe `v2`, więc stare wpisy po prostu wygasają.
- W bazie kluczem jest `sha256` klucza logicznego (`char(64)`, małe litery hex), bo baza ma `utf8mb4_general_ci` i porównanie tekstu ignoruje znaki diakrytyczne: `żary` i `zary` byłyby jednym wierszem. Klucz logiczny zostaje w osobnej kolumnie do podglądu.
- Wartość z cache jest przy odczycie sprawdzana schematem Zod. Wpis, który nie pasuje (np. po wycofaniu deployu), liczy się jako brak wpisu, a nie błąd 500.
- Okno nieświeżych danych: bieżące i prognoza 48 h po wygaśnięciu, wyszukiwanie 30 dni. Starszych nie oddajemy; sprzątanie co godzinę (`setInterval` z `unref`) kasuje do 1000 wierszy po `stale_until` i liczniki budżetu starsze niż 2 miesiące.
- Po nieudanym odświeżeniu w tle ten sam klucz nie jest odświeżany w tle przez 60 s, żeby każde trafienie w nieświeży wpis nie pytało znowu źródła, które nie działa.
- Bez pamięci podręcznej w procesie (LRU) w etapie 1: odczyt z bazy po kluczu głównym wystarcza. Wraca, jeśli pomiar w zadaniu 11 pokaże potrzebę.
- Baza niedostępna: budżetu nie da się sprawdzić, więc API nie pyta źródła (fail closed) i oddaje 503 `source_unavailable`. Throttler działa w pamięci, więc nadal chroni.
- Wywołanie Open-Meteo: limit czasu 5 s na całe wywołanie, z treścią odpowiedzi (`AbortController` z `setTimeout`), jedna próba, bez ponawiania (każde ponowienie kosztuje budżet). Szacowany koszt przed wywołaniem: prognoza 2, bieżące 1, wyszukiwanie 1. Po odpowiedzi zapisujemy koszt z `X-RateLimit-Cost`; bez nagłówka, także po limicie czasu i błędzie sieci, zapisujemy szacunek (źródło mogło je policzyć).
- `reserve` to „sprawdź, potem wydaj”, bez blokady: równoległe zapytania mogą przekroczyć próg o kilka wywołań. Przy jednym procesie i 50% zapasu to akceptowalne; zapisane w komentarzu w kodzie.
- Wyszukiwanie liczy się do tego samego budżetu co prognoza (wspólny licznik w Open-Meteo jest niesprawdzony, więc liczymy ostrożnie).
- Drugi limit na IP, na pobrania ze źródła: 10 na minutę, 100 na godzinę, 300 na dobę. Jedno zapytanie zużywa najwyżej jedno pobranie, także prognoza z dwoma wpisami. Odświeżenie w tle też je zużywa; gdy limit jest wyczerpany, odświeżenie jest pomijane, a klient dostaje nieświeże dane. Rachunek przy koszcie nowej kratki 2,6 (zmierzony: 1 + 1,6) do 3 (szacunek: 1 + 2): bez limitu klient z 60 zapytaniami na minutę zużyłby godzinny budżet w ok. 14–16 minut, a dobowy w ok. 1–2 godziny (po progu godzinowym czeka na następne okno UTC); sam limit minutowy wydłużyłby to do ok. 3 godzin; z trzema oknami (UTC, jak budżet) jedno IP to najwyżej 780–900 z 5000, czyli ok. 16–18% budżetu dobowego. Wielu adresów naraz to nie zatrzyma; wtedy działa budżet i dane z cache.
- Prognoza: wpisy `current` i `forecast` pobierane równolegle, więc odpowiedź przy wiszącym źródle przychodzi po ok. 5 s, a nie 10 s. `max-age` to mniejsza z dwóch wartości.
- Każdy błąd ma kształt `{ statusCode, error, message }` (filtr uzupełnia brakujące `error`, np. w 429 throttlera, nazwą statusu HTTP). Nasze kody są w polu `error`: 503 `source_unavailable` albo `budget_exhausted` (z `Retry-After`), 502 `source_error` (odpowiedź 4xx od źródła inna niż 429), 429 `too_many_new_places` (z `Retry-After`).
- `Cache-Control`: świeże dane `public, max-age=<sekundy do wygaśnięcia>`, nieświeże `no-cache`, błędy, `/api/health` i `/api/status` `no-store`, wyszukiwanie `public, max-age=86400`.
- `smoke.sh` po deployu nie pyta Open-Meteo (awaria źródła nie może cofać deployu): sprawdza `/api/docs-json` (200, są ścieżki `/api/forecast` i `/api/places/search`) i `/api/forecast?lat=999&lon=0` (400, działa walidacja).
- Testy integracyjne tylko na bazie z `TEST_DATABASE_URL`, której nazwa kończy się na `_test` (inaczej pomocnik testów przerywa, zanim cokolwiek wyczyści). W DDEV to `weatherhub_test` zakładana przez hook, w CI baza usługi przemianowana na `weatherhub_test`. Projekt `int` z `fileParallelism: false`; każdy plik czyści swoje tabele w `beforeEach`.
- Każde zapytanie do bazy w `DbCacheStore` i `BudgetService` ma limit 2 s (jak `DbHealth`); po nim `StorageUnavailableError`, więc zawieszona baza daje 503, a nie wiszące zapytanie.
- Logi nie zawierają klucza cache, adresu Open-Meteo ani query string (wszystkie mogą nieść wpisane miasto); błąd odświeżenia w tle loguje tylko rodzaj wpisu (`current`, `forecast`, `search`).
- Gałęzie i PR-y po jednym na zadanie, jak w etapie 0. Każdy merge do `main` od razu wdraża, więc kolejność jest pilnowana: migracje w deployu (zadanie 3) i limity na IP (zadanie 7) wchodzą przed endpointami (zadanie 8).

## Review Focus

1. **Złe parametry zapytania** (`lat=`, `lat=abc`, `lat=1&lat=2`, `lat=91`, `q=` ze spacjami): 400, nigdy prognoza dla 0,0 ani 500 (`z.coerce.number('')` daje 0, więc bez `coerce`). Test: zadanie 1 (schematy) i zadanie 8 (e2e).
2. **Wpis cache z innej wersji kodu** (inny kształt JSON po deployu albo wycofaniu): traktowany jak brak wpisu, aplikacja pobiera dane od nowa. Test: zadanie 4.
3. **Źródło nie działa, odpowiada 429 albo wisi:** są dane w cache, więc oddajemy je ze `stale: true`; nie ma, więc 503 z kodem błędu najpóźniej po ok. 6 s. Test: zadanie 6 (klient) i zadanie 8 (e2e).
4. **Jeden klient pyta o wiele nowych miejsc:** po 10 nowych miejscach w minucie dostaje 429 `too_many_new_places`, a budżet zostaje dla innych; trafienia w cache dalej przechodzą. Test: zadanie 7 i zadanie 8.
5. **Baza niedostępna:** prognoza daje 503 `source_unavailable` w mniej niż 3 s, `/api/health` dalej 503 `degraded`, proces żyje. Test: zadanie 8 (e2e z podmienionym magazynem, który rzuca).

---

## Zadania dla Łukasza

- [ ] **Z1. Zgoda na instalację** zależności z „Global Constraints” (pytam przy zadaniach 1, 2, 7, 9).
- [ ] **Z2. Zgoda na ponowne `install-server.sh`** na serwerze w zadaniu 3 (zmiana `remote.sh` i `ensure-api.sh`), z kopią obecnych skryptów przed zmianą.

### Zadanie 1: Schematy Zod w `packages/shared`

**Gałąź:** `feat/shared-schemas`.

**Pliki:**
- Nowe: `packages/shared/src/grid.ts`, `packages/shared/src/places.ts`, `packages/shared/src/forecast.ts`, `packages/shared/src/errors.ts`, testy `*.test.ts` obok każdego, `packages/shared/vitest.config.ts` (próg pokrycia 80% linii)
- Modyfikacja: `packages/shared/src/index.ts`, `packages/shared/package.json` (`zod` w `dependencies`), `pnpm-workspace.yaml` (`zod` w `catalog`, żeby shared i api miały tę samą wersję)

**Interfejsy (produkuje):**
- `roundToGrid(value: number, step?: number): number` (domyślnie 0.1, bez `-0`), `gridKey(lat: number, lon: number): string` (np. `"50.1:19.9"`, zawsze z jedną cyfrą po przecinku)
- `latitudeParam`, `longitudeParam`: schematy dla wartości z query (string → number; pusty, nienumeryczny, tablica, poza zakresem → błąd)
- `forecastQuerySchema` → `{ lat: number; lon: number }`; `placeSearchQuerySchema` → `{ q: string; lang: 'pl' | 'en' }` (`q` 2–100 znaków po `trim`, `lang` domyślnie `'en'`)
- `placeSchema`/`Place`: `{ id: number; name: string; latitude: number; longitude: number; country: string | null; countryCode: string | null; admin1: string | null; admin2: string | null; timezone: string | null; population: number | null }`; `placeSearchResponseSchema`/`PlaceSearchResponse`: `{ results: Place[] }`
- `forecastResponseSchema`/`ForecastResponse`:
  - `location: { latitude, longitude, elevation, timezone, utcOffsetSeconds }`
  - `current: { time, temperature, apparentTemperature, humidity, precipitation, weatherCode, cloudCover, pressure, windSpeed, windDirection, isDay }`
  - `hourly: Array<{ time, temperature, precipitationProbability, precipitation, weatherCode, windSpeed }>` (48 pozycji)
  - `daily: Array<{ date, weatherCode, temperatureMax, temperatureMin, precipitationSum, precipitationProbabilityMax, sunrise, sunset, windSpeedMax, uvIndexMax }>` (16 pozycji)
  - `meta: { currentFetchedAt: string; forecastFetchedAt: string; stale: boolean }`
  - czasy jako lokalne ISO bez strefy, jak zwraca Open-Meteo przy `timezone=auto`; wartości liczbowe mogą być `null` (brak danych modelu)
- schematy i typy części, eksportowane osobno (używa ich cache w zadaniu 8): `forecastLocationSchema`/`ForecastLocation`, `forecastCurrentSchema`/`ForecastCurrent`, `forecastHourSchema`/`ForecastHour`, `forecastDaySchema`/`ForecastDay`
- `apiErrorCodeSchema`/`ApiErrorCode` = `'source_unavailable' | 'budget_exhausted' | 'source_error' | 'too_many_new_places'`; `apiErrorSchema`/`ApiError` = `{ statusCode: number; error: string; message: string | string[] }`

- [x] **Krok 1:** testy:
  - `roundToGrid(50.06) === 50.1`, `roundToGrid(-0.04) === 0` (`Object.is(…, 0)`), `gridKey(50.06, 19.94) === '50.1:19.9'`
  - `forecastQuerySchema.safeParse({ lat: '', lon: '0' }).success === false`; to samo dla `'abc'`, `['1','2']`, `'91'`, `'-181'` (dla `lon`); `{ lat: '50.06', lon: '19.94' }` → `{ lat: 50.06, lon: 19.94 }`
  - `placeSearchQuerySchema`: `q: '  '` i `q: 'a'` → błąd; `q: ' Kraków '` → `'Kraków'`, `lang` brak → `'en'`, `lang: 'de'` → błąd
  - `forecastResponseSchema` przyjmuje przykładowy obiekt z `null` w wartościach i odrzuca brak `meta`; `placeSchema` przyjmuje `timezone: null`
- [x] **Krok 2:** `pnpm --filter @weatherhub/shared test` → FAIL.
- [x] **Krok 3:** instalacja `zod` (za zgodą), implementacja według interfejsów.
- [x] **Krok 4:** `pnpm --filter @weatherhub/shared test --coverage` zielone, pokrycie ≥ 80%.
- [x] **Krok 5:** gate (`check:workspace`, `lint`, `format:check`, `type-check`, `test:coverage`, `build`), Fable (medium), commit `feat(shared): add zod schemas for places and forecast`, PR. Wynik: schematy w `grid.ts`, `query.ts`, `places.ts`, `forecast.ts`, `errors.ts`; 36 testów, pokrycie 100%; po review Fable: limit 32 znaków dla współrzędnych, `-0` → `0`, `sideEffects: false` (zod nie trafia do bundla frontu).

### Zadanie 2: Tabele i migracje Drizzle

**Gałąź:** `feat/api-migrations`. Po zadaniu 1.

**Pliki:**
- Nowe: `apps/api/drizzle.config.ts`, `apps/api/src/db/schema.ts` (bez względnych importów `.js`, bo czyta go drizzle-kit), `apps/api/src/db/storage-error.ts`, `apps/api/src/db/run-migrations.ts`, `apps/api/src/migrate.ts`, `apps/api/drizzle/*` (wygenerowane), `apps/api/src/db/schema.int-spec.ts`, `apps/api/src/migrate.spec.ts`, `apps/api/test/int-db.ts` (pomocnik: migracje raz, czyszczenie tabel)
- Modyfikacja: `apps/api/package.json` (`files: ["dist", "drizzle"]`, skrypty `db:generate`, `db:migrate`, `db:check`), `apps/api/vitest.config.ts` (`int`: `fileParallelism: false`; pokrycie bez `src/main.ts` i `src/migrate.ts`), `.ddev/config.yaml` (hook zakładający bazę `weatherhub_test`, `TEST_DATABASE_URL`), `.github/workflows/ci.yml` (krok `db:check` w jobie `lint`; baza usługi `weatherhub_test`, `TEST_DATABASE_URL`; raport pokrycia API przez `test:coverage:all`)

**Interfejsy (produkuje):**
- tabela `cache_entries`: `key_hash char(64)` PK (sha256 klucza logicznego), `cache_key varchar(255)` (klucz logiczny, do podglądu), `value json`, `fetched_at datetime(3)`, `fresh_until datetime(3)`, `stale_until datetime(3)` z indeksem
- tabela `upstream_budget`: `window_kind enum('minute','hour','day','month')`, `window_start datetime`, `cost decimal(12,4) default 0`, PK (`window_kind`, `window_start`)
- tabela `upstream_block`: `id tinyint` PK (zawsze 1), `blocked_until datetime(3)`
- wygenerowany SQL poprawiony ręcznie na `CREATE TABLE IF NOT EXISTS`: DDL w MariaDB nie jest transakcyjny, więc migracja przerwana w połowie da się powtórzyć (opis odzyskiwania w README w zadaniu 3)
- `class StorageUnavailableError extends Error` (`apps/api/src/db/storage-error.ts`): każdy błąd bazy w `DbCacheStore` i `BudgetService` jest w nią opakowany (z `cause`), bez adresu bazy w komunikacie
- `runMigrations(db: MySql2Database, migrationsFolder: string): Promise<void>` (`migrate` z `drizzle-orm/mysql2/migrator`)
- `dist/migrate.js`: czyta `DATABASE_URL` przez `loadConfig`, uruchamia migracje z `../drizzle`, kończy kodem 0; przy błędzie wypisuje tylko `migrate: failed (<kod>)`, gdzie kod to `err.cause?.code ?? err.code ?? 'unknown'` (drizzle 0.45 opakowuje błąd `mysql2` w `DrizzleQueryError`), i kończy kodem 1 (błędy `mysql2` zawierają użytkownika i host, a log deployu trafia do GitHub Actions); limit 60 s
- `db:check`: `drizzle-kit generate` nie tworzy nowego pliku (`git diff --exit-code -- drizzle` i brak nowych plików), czyli schemat i migracje są zgodne
- testy `int` używają tylko `TEST_DATABASE_URL` (nazwa bazy kończy się na `_test`, patrz „Decyzje Claude'a”)
- skrypt `test:coverage:all` w `apps/api`: `vitest run --coverage` z obydwoma projektami; w zadaniu 11 dostaje próg 80% (`--coverage.thresholds.lines=80`), a lokalny gate `test:coverage` (tylko `unit`) zostaje bez progu dla API

- [x] **Krok 1:** testy:
  - `schema.int-spec.ts`: po `runMigrations` istnieją trzy tabele; drugie uruchomienie nic nie zmienia; `INSERT … ON DUPLICATE KEY UPDATE cost = cost + 1.5` na `upstream_budget` daje sumę 3 po dwóch wywołaniach
  - `migrate.spec.ts`: `DrizzleQueryError` z `cause` o `code: 'ER_ACCESS_DENIED_ERROR'` i komunikatem z `user@host` daje na wyjściu `migrate: failed (ER_ACCESS_DENIED_ERROR)`, bez `user@host`, kod wyjścia 1
- [x] **Krok 2:** `ddev exec pnpm --filter @weatherhub/api test:int` → FAIL.
- [x] **Krok 3:** instalacja `drizzle-kit` (dev, za zgodą), schemat, `pnpm --filter @weatherhub/api db:generate`, przegląd wygenerowanego SQL (tylko trzy `CREATE TABLE`), poprawka na `IF NOT EXISTS`.
- [x] **Krok 4:** `test:int` zielone w DDEV dwa razy z rzędu (baza aplikacji nietknięta); `pnpm --filter @weatherhub/api build && node apps/api/dist/migrate.js` w DDEV kończy się kodem 0 dwa razy z rzędu; `db:check` zielone, a po ręcznej zmianie w `schema.ts` czerwone.
- [x] **Krok 5:** gate, Fable, commit `feat(api): add cache and budget tables with drizzle migrations`, PR (CI uruchamia `test:int` z MariaDB 10.6). Wynik: logika `migrate.js` w `src/db/migrate-command.ts` (testowalna bez bazy); `db:check` uruchamia też `scripts/ci/check-migrations.mjs` (rosnące `when` w journalu, DDL tylko z `IF NOT EXISTS`), bo migrator drizzle po cichu pomija migrację ze starszym `when`; `schema.ts` pokryje zadanie 4.

### Zadanie 3: Migracje w deployu

**Gałąź:** `chore/deploy-migrations`. Po zadaniu 2, przed zadaniem 8.

**Pliki:**
- Modyfikacja: `scripts/deploy/server/remote.sh` (krok migracji w `deploy`), `scripts/deploy/server/ensure-api.sh` (komenda `migrate <katalog-wydania>`; nagłówek: cron co 15 minut, odłożone z A2), `scripts/deploy/server.test.mjs`, `scripts/deploy/pack.sh` (sprawdza `api/dist/migrate.js` i `api/drizzle/meta/_journal.json`), `README.md` (sekcja „Deployment”: migracje, zasada „tylko dodające”, co zrobić po przerwanej migracji)

**Interfejsy:**
- `ensure-api.sh migrate <dir>`: w `<dir>/api` uruchamia `NODE_BIN` z tymi samymi `NODE_FLAGS` co API i `--env-file=$BASE/shared/.env` na `dist/migrate.js`, z `timeout 120`.
- `remote.sh deploy`: po sprawdzeniu plików wydania, jeszcze w katalogu `.incoming-*` (pułapka `EXIT` usuwa go przy błędzie), przed `mv` i `set_previous`, woła `ensure-api.sh migrate`. Błąd → `current` bez zmian, komunikat `remote: migrations failed; kept <id>`, kod ≠ 0.
- `rollback` i `restart` nie uruchamiają migracji.

- [x] **Krok 1:** na serwerze tylko odczyt: `SHOW GRANTS` użytkownika bazy WeatherHub ma `CREATE`, `ALTER`, `INDEX` (bez wypisywania hasła). Bez tego zadanie wraca do planowania. Wynik (2026-12-17): `ALL PRIVILEGES` na własnej bazie, baza pusta.
- [x] **Krok 2:** testy w `server.test.mjs` (fałszywe `dist/migrate.js` w paczce testowej): udany deploy uruchamia migrację raz i przed restartem API (kolejność z pliku znacznika); migracja z kodem 1 zostawia poprzednie `current`, działający stary proces i brak katalogu `.incoming-*`; wydanie bez `dist/migrate.js` jest odrzucane.
- [x] **Krok 3:** `pnpm test:scripts` → FAIL; implementacja; `pnpm test:scripts` zielone; gate; Fable.
- [x] **Krok 4:** commit `chore(deploy): run database migrations before switching releases`, push i PR (za zgodą). Po zielonym CI i review: kopia obecnych skryptów na serwerze, `install-server.sh` z tej gałęzi (Z2), od razu potem merge, żeby sumy kontrolne w `push.sh` się zgadzały. Po deployu z `main`: `remote.sh status` i tabele w bazie produkcyjnej (`SHOW TABLES`). Wynik (2026-12-17): PR #23, kopia skryptów i `install-server.sh` przed merge'em; deploy z `main` wypisał `migrate: done`, na produkcji trzy tabele i jedna migracja w `__drizzle_migrations`.

### Zadanie 4: Cache (`CacheStore`, `DbCacheStore`, `CachedFetcher`)

**Gałąź:** `feat/api-cache`. Po zadaniu 2.

**Pliki:**
- Nowe: `apps/api/src/cache/cache-store.ts`, `apps/api/src/cache/db-cache-store.ts`, `apps/api/src/cache/cached-fetcher.ts`, `apps/api/src/cache/cache.module.ts`, `apps/api/src/cache/cached-fetcher.spec.ts`, `apps/api/src/cache/db-cache-store.int-spec.ts`
- Modyfikacja: `apps/api/package.json` (`zod` z katalogu)

**Interfejsy (produkuje):**
- `interface StoredEntry { value: unknown; fetchedAt: Date; freshUntil: Date; staleUntil: Date }`
- `interface CacheStore { get(key: string): Promise<StoredEntry | undefined>; set(key: string, entry: StoredEntry): Promise<void>; deleteExpired(now: Date, limit: number): Promise<number> }`, token `CACHE_STORE`. `key` to klucz logiczny; hashuje go `DbCacheStore`.
- `interface CachePolicy { freshMs: number; staleMs: number }`
- `interface CachedResult<T> { value: T; fetchedAt: Date; freshUntil: Date; stale: boolean; outcome: 'hit' | 'miss' | 'stale' }`
- `class CachedFetcher { constructor(store: CacheStore, clock: () => Date); get<T>(key: string, schema: z.ZodType<T>, policy: CachePolicy, load: () => Promise<T>, options?: { beforeLoad?: () => void; label?: string }): Promise<CachedResult<T>> }` (`label`, np. `forecast`, trafia do logów zamiast klucza):
  - świeży wpis → bez `load`
  - nieświeży (przed `staleUntil`) → od razu wpis ze `stale: true`; w tle `beforeLoad()` i `load` (gdy `beforeLoad` rzuci, odświeżenie jest pomijane; błąd `load` tylko w logu z `label`, potem 60 s bez odświeżania tego klucza w tle)
  - brak wpisu, wpis po `staleUntil` albo wartość niezgodna ze schematem → `beforeLoad()` (może rzucić i przerwać, np. limit nowych miejsc), potem czeka na `load`, zapisuje, oddaje; błąd `load` przechodzi dalej
  - jedno `load` na klucz naraz (mapa obietnic, czyszczona w `finally`); kto dołącza do trwającego `load`, nie woła `beforeLoad`
  - `StorageUnavailableError` z `store.get` przechodzi dalej (fail closed); błąd `store.set` po udanym `load` tylko w logu, wynik i tak wraca

- [x] **Krok 1:** testy `cached-fetcher.spec.ts` (magazyn w pamięci, sztuczny zegar):
  - świeży wpis nie woła `load`
  - nieświeży oddaje `stale: true` i woła `load` raz w tle, a następne zapytanie dostaje nową wartość
  - nieudane odświeżenie w tle: przez 60 s kolejne trafienia nie wołają `load`, po 60 s wołają
  - nieświeży wpis i `beforeLoad`, które rzuca → odpowiedź ze `stale: true`, `load` niewywołane
  - 10 równoległych `get` bez wpisu → `load` i `beforeLoad` wywołane raz, wszyscy dostają ten sam wynik
  - `beforeLoad` rzuca → `get` odrzuca tym błędem, `load` niewywołane
  - wpis `{ foo: 1 }` niezgodny ze schematem → `load` i nadpisanie
  - `load` odrzuca przy braku wpisu → `get` odrzuca tym samym błędem, a następne `get` znowu woła `load`
- [x] **Krok 2:** test `db-cache-store.int-spec.ts`: `set` + `get` zwraca obiekt (nie string JSON) i te same daty z dokładnością do ms; drugie `set` nadpisuje; klucze `search:v1:pl:krakow` i `search:v1:pl:kraków` to dwa osobne wpisy; `deleteExpired` usuwa tylko wiersze po `stale_until` i nie więcej niż `limit`; zapytanie, które wisi dłużej niż 2 s (np. `SELECT SLEEP(5)` podstawione w teście), kończy się `StorageUnavailableError`.
- [x] **Krok 3:** testy → FAIL; implementacja; testy zielone (`test` i `test:int` w DDEV).
- [x] **Krok 4:** gate, Fable, commit `feat(api): add database cache with stale-while-revalidate`, PR. Wynik: `mysql2` sam parsuje kolumnę JSON MariaDB (bez `JSON.parse` w `DbCacheStore`); po review Fable `StorageUnavailableError` trzyma tylko kod błędu (błąd drizzle ma w treści SQL z kluczem), a nieudany zapis cache blokuje odświeżanie w tle na 60 s. Limit sesji `max_statement_time` i `queueLimit` puli odłożone do pomiaru w zadaniu 11.

### Zadanie 5: Budżet wywołań

**Gałąź:** `feat/api-budget`. Po zadaniu 2.

**Pliki:**
- Nowe: `apps/api/src/budget/budget-windows.ts`, `apps/api/src/budget/budget.service.ts`, `apps/api/src/budget/budget.module.ts`, `apps/api/src/budget/budget-windows.spec.ts`, `apps/api/src/budget/budget.service.int-spec.ts`

**Interfejsy (produkuje):**
- `type WindowKind = 'minute' | 'hour' | 'day' | 'month'`; `BUDGET_LIMITS = { minute: 300, hour: 2500, day: 5000, month: 150000 } as const`
- `windowStart(kind: WindowKind, now: Date): Date`, `windowEnd(kind: WindowKind, now: Date): Date` (okna wg UTC)
- `blockedUntilFrom429(retryAfter: string | null, reason: string | null, now: Date): Date`: `Retry-After` jako liczba sekund albo data HTTP; inaczej `reason` z „daily”/„hourly”/„minutely” (bez wielkości liter) → koniec tego okna; inaczej +1 h
- `class BudgetExhaustedError extends Error { retryAt: Date }`
- `class BudgetService`:
  - `reserve(estimate: number, now: Date): Promise<void>`: rzuca `BudgetExhaustedError`, gdy blokada trwa albo którekolwiek okno przekroczyłoby próg; `retryAt` to koniec najbliższego pełnego okna albo blokady
  - `record(cost: number, now: Date): Promise<void>`: upsert we wszystkich czterech oknach
  - `block(until: Date): Promise<void>`, `cleanup(now: Date): Promise<void>`

- [x] **Krok 1:** testy `budget-windows.spec.ts`: początek i koniec okien dla `2026-12-31T23:59:59.500Z` (koniec miesiąca i roku); `blockedUntilFrom429('120', null, now)` = now + 120 s; `('Thu, 31 Dec 2026 23:00:00 GMT', null, now)` = ta data; `(null, 'Daily API request limit exceeded…', now)` = następna północ UTC; `(null, null, now)` = now + 1 h.
- [x] **Krok 2:** testy `budget.service.int-spec.ts`: `record(299.5)` w minucie, potem `reserve(1)` → `BudgetExhaustedError` z `retryAt` = koniec minuty; `reserve(0.5)` przechodzi; po `block(+10 min)` `reserve(1)` rzuca z tym `retryAt`; `cleanup` usuwa okna starsze niż 2 miesiące.
- [x] **Krok 3:** testy → FAIL; implementacja; testy zielone.
- [x] **Krok 4:** gate, Fable, commit `feat(api): count Open-Meteo calls against a call budget`, PR. Wynik:
  - `retryAt` to koniec pełnego okna, które kończy się najpóźniej (albo blokady, jeśli trwa dłużej): wcześniejsza próba i tak by nie przeszła.
  - `blockedUntilFrom429` rozumie też „Monthly”, trzyma blokadę między 1 minutą a 31 dniami (zły nagłówek nie zatrzyma źródła na zawsze, a `Retry-After: 0` albo limit dzienny tuż przed północą nie puści od razu kolejnego 429); data w `Retry-After` musi kończyć się na `GMT` i być w przyszłości.
  - `block` nie skraca dłuższej blokady (`GREATEST`).
  - `cleanup(now, limit = 10 000)` zwraca liczbę usuniętych wierszy: okna minutowe i godzinowe po 2 dniach, dzienne i miesięczne sprzed miesiąca sprzed dwóch miesięcy (wierszy minutowych byłoby inaczej ok. 90 tys.).
  - `record` i `reserve` odrzucają koszt ujemny, nieskończony albo większy niż próg miesięczny (`RangeError`), `block` nieprawidłową datę; koszt zapisywany z 4 miejscami po przecinku, a porównanie z progiem liczone w dziesięciotysięcznych, jak w kolumnie.
  - `reserve` sprawdza wszystkie okna, także bez wiersza, więc sam szacunek ponad próg też jest odrzucany.

### Zadanie 6: Klient Open-Meteo

**Gałąź:** `feat/api-open-meteo`. Po zadaniach 1, 5.

**Pliki:**
- Nowe: `apps/api/src/open-meteo/open-meteo.client.ts`, `apps/api/src/open-meteo/mappers.ts`, `apps/api/src/open-meteo/open-meteo.module.ts`, `apps/api/src/open-meteo/open-meteo.client.spec.ts`, `apps/api/src/open-meteo/mappers.spec.ts`, `apps/api/src/open-meteo/__fixtures__/{current-krakow,forecast-krakow,search-krakow-pl,search-empty}.json` (nagrane raz `curl`-em, 4 wywołania)

**Interfejsy (produkuje):**
- `class UpstreamError extends Error { kind: 'unavailable' | 'bad_response' }` (`unavailable`: sieć, limit czasu, 5xx; `bad_response`: 4xx inne niż 429 albo JSON niezgodny z oczekiwanym)
- `class OpenMeteoClient { constructor(budget: BudgetService, fetchFn = fetch, clock = () => new Date()); current(lat: number, lon: number): Promise<{ location: ForecastLocation; current: ForecastCurrent }>; forecast(lat: number, lon: number): Promise<{ location: ForecastLocation; hourly: ForecastHour[]; daily: ForecastDay[] }>; searchPlaces(q: string, lang: 'pl' | 'en'): Promise<Place[]> }`
- kolejność w każdym wywołaniu: `budget.reserve(szacunek)` → `fetch` z limitem 5 s (`AbortController`, obejmuje też treść) → `budget.record(X-RateLimit-Cost ?? szacunek)` zawsze po wysłaniu zapytania (także przy błędzie HTTP, limicie czasu i błędzie sieci) → 429: `budget.block(blockedUntilFrom429(...))` i `BudgetExhaustedError`
- parametry (adres `https://api.open-meteo.com/v1/forecast`, zawsze `timezone=auto`):
  - bieżące: `current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m&forecast_days=1`
  - prognoza: `hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m&forecast_hours=48&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,sunrise,sunset,wind_speed_10m_max,uv_index_max&forecast_days=16` (sprawdzone 2026-12-17: 48 godzin, 16 dni, koszt 1,6)
  - wyszukiwanie: `https://geocoding-api.open-meteo.com/v1/search?name=<q>&count=10&language=<lang>&format=json`; brak pola `results` → `[]`
- po review zadania 5: `X-RateLimit-Cost`, który nie jest liczbą od 0 do progu miesięcznego, zastępuje szacunek (inaczej `record` rzuci `RangeError`); przy 429 `block` musi się wykonać także wtedy, gdy `record` rzuci (`try`/`finally`); `StorageUnavailableError` z `record` po udanym pobraniu: dane tego wywołania wracają, ale klient trzyma niezapisany koszt w pamięci i każde następne wywołanie najpierw musi go zapisać, inaczej rzuca `StorageUnavailableError` bez `fetch` (baza, która czyta, a nie zapisuje, nie może otworzyć drogi do źródła bez liczenia); tak samo `blockedUntil` z 429 zostaje w pamięci, gdy `block` się nie zapisze. Test: `record` odrzuca raz → dane wracają, następne wywołanie nie woła `fetchFn`, dopóki `record` nie przejdzie
- `mappers.ts`: czyste funkcje z surowego JSON (sprawdzanego schematem Zod surowej odpowiedzi) na kształty z `@weatherhub/shared`

- [x] **Krok 1:** testy `mappers.spec.ts` na nagraniach: 48 pozycji `hourly`, 16 `daily`, nazwy pól jak w `ForecastResponse`; wyszukiwanie „Kraków” po polsku zwraca miasto z `countryCode: 'PL'`; `search-empty` → `[]`.
- [x] **Krok 2:** testy `open-meteo.client.spec.ts` (podmieniony `fetchFn` i `BudgetService`):
  - koszt z nagłówka `X-RateLimit-Cost: 1.7142857` trafia do `record`; brak nagłówka → szacunek
  - 429 z `{"error":true,"reason":"Hourly API request limit exceeded…"}` → `block` do końca godziny i `BudgetExhaustedError`
  - 500 → `UpstreamError('unavailable')`; 400 → `UpstreamError('bad_response')`
  - `fetchFn`, który nigdy się nie kończy, przy sztucznych timerach po 5 s → `UpstreamError('unavailable')` i `record(szacunek)`
  - `reserve` rzuca → `fetchFn` nie zostaje wywołany
- [x] **Krok 3:** testy → FAIL; nagranie fikstur; implementacja; testy zielone.
- [x] **Krok 4:** gate, Fable, commit `feat(api): add Open-Meteo client with recorded fixtures`, PR. Wynik:
  - Nagrania z 2026-12-17: koszt bieżących 1,0, prognozy 1,6; geokodowanie nie wysyła `X-RateLimit-Cost`, więc liczy się szacunek 1.
  - `location` w odpowiedzi to kratka, o którą pytamy (zaokrąglone `lat`, `lon`), a nie komórka modelu, do której źródło ją przesunęło (np. 50,111244), więc zgadza się z kluczem cache.
  - Limit 5 s obejmuje też czytanie treści odpowiedzi (własny `AbortController` z `setTimeout` zamiast `AbortSignal.timeout`, więc działa też na sztucznych timerach w testach).
  - Niezapisany koszt i blokada: równoległe wywołania czekają na jedną próbę spłaty, więc żadne nie wychodzi do źródła w trakcie. Po review DeepSeek zadania 5: `timeout` bazy jest niejednoznaczny (zapis może przejść później), więc spłata może policzyć jedno wywołanie dwa razy; to błąd w bezpieczną stronę (mniej wywołań, nie więcej), ograniczony do kosztu jednego wywołania.
  - Po review Fable: `UpstreamError` niesie status HTTP (do logów, bez danych użytkownika); wyszukiwanie pomija pojedynczy wynik niezgodny ze schematem zamiast odrzucać całość, a puste pola miejsc przyjmuje także jako `null`; spłata długu powtarza się, dopóki wywołania w toku coś do niego dopisują.
  - Pomocnik nagrań w `apps/api/test/open-meteo-fixtures.ts` (poza `src`, więc nie trafia do `dist`).

### Zadanie 7: Limity na IP i kontekst zapytania

**Gałąź:** `feat/api-throttler`. Po zadaniu 4, przed zadaniem 8 (endpointy nie mogą trafić na produkcję bez limitów).

**Pliki:**
- Nowe: `apps/api/src/http/client-ip.ts`, `apps/api/src/http/request-context.ts`, `apps/api/src/http/ip-throttler.guard.ts`, `apps/api/src/http/new-places-quota.ts`, testy `client-ip.spec.ts`, `new-places-quota.spec.ts`, `apps/api/test/throttle.e2e-spec.ts` (kontroler tylko do testu)
- Modyfikacja: `apps/api/src/app.module.ts` (`ThrottlerModule`, 60 na 60 s, globalny guard), `apps/api/src/configure-app.ts` (middleware kontekstu), `apps/api/src/health/health.controller.ts` (`@SkipThrottle()`)

**Interfejsy (produkuje):**
- `clientIp(remoteAddress: string | undefined, forwardedFor: string | string[] | undefined): string`: przy `127.0.0.1`, `::1` albo `::ffff:127.0.0.1` ostatnia niepusta wartość z `X-Forwarded-For` (po `trim`), o ile `net.isIP` ją uznaje; w każdym innym przypadku `remoteAddress ?? 'unknown'`. Adres IPv6 skracany do prefiksu `/64` (klient zwykle dostaje całą podsieć i mógłby zmieniać adres). Podrobione wartości nie są dowolnym tekstem, więc mapa throttlera nie rośnie od długich kluczy.
- `RequestContext` (`AsyncLocalStorage`): `{ requestId: string; clientIp: string }`, ustawiany przez middleware na początku każdego zapytania; `requestId` to nowy `crypto.randomUUID()` (nagłówka z zewnątrz nie przyjmujemy); `currentRequest(): RequestContext | undefined`. Kontekst przechodzi też do odświeżeń w tle uruchomionych przez to zapytanie.
- `IpThrottlerGuard extends ThrottlerGuard` z `getTracker` opartym na `clientIp`
- `class TooManyNewPlacesError extends Error { retryAt: Date }`; `class NewPlacesQuota { constructor(limits = { minute: 10, hour: 100, day: 300 }, clock = () => Date.now()); take(ip: string): void }`: rzuca `TooManyNewPlacesError` po przekroczeniu któregokolwiek okna (`retryAt` = koniec tego okna); wygasłe wpisy usuwa przy `take`; przy ponad 10 000 śledzonych IP odmawia nowym (fail closed)
- `onceForRequest(fn: () => void): () => void`: pierwsze wywołanie woła `fn` (i zapamiętuje jej wyjątek), kolejne powtarzają ten sam wynik; usługa tworzy jedną taką funkcję na zapytanie i przekazuje ją jako `beforeLoad` do obu wpisów prognozy

- [x] **Krok 1:** testy `client-ip.spec.ts`: `('127.0.0.1', '1.1.1.1, 2.2.2.2')` → `'2.2.2.2'`; `('203.0.113.5', '1.1.1.1')` → `'203.0.113.5'`; `('::1', undefined)` → `'::1'`; `('127.0.0.1', ' , ')` → `'127.0.0.1'`; `('127.0.0.1', 'x'.repeat(5000))` → `'127.0.0.1'`.
- [x] **Krok 2:** testy `new-places-quota.spec.ts`: 10 × `take('a')` przechodzi, 11. rzuca z `retryAt` ≤ 60 s; `take('b')` dalej przechodzi; po 60 s (sztuczny zegar) `take('a')` przechodzi; 100 pobrań rozłożonych na godzinę → 101. rzuca z `retryAt` = koniec okna godzinnego. Test `onceForRequest`: dwa wywołania → `fn` raz; gdy `fn` rzuca, oba wywołania rzucają tym samym błędem.
- [x] **Krok 3:** test e2e: 61. zapytanie z tym samym `X-Forwarded-For` w ciągu minuty → 429 z `Retry-After`; inny `X-Forwarded-For` przechodzi; `/api/health` nie jest limitowane; kontroler testowy widzi `currentRequest().clientIp`.
- [x] **Krok 4:** instalacja `@nestjs/throttler` (za zgodą); testy → FAIL; implementacja; testy zielone.
- [ ] **Krok 5:** gate, Fable, commit `feat(api): limit requests and new places per client IP`, PR. Po deployu sprawdzenie na produkcji, że limit liczy prawdziwe IP, a nie podrobiony nagłówek: 61 zapytań `GET /api/forecast?lat=999&lon=0` (throttler działa przed walidacją, źródło niepytane), każde z innym `X-Forwarded-For` → 61. dostaje 429.
  - Wynik: `@nestjs/throttler` 6.8.0 ma własne `normalizeIp` (IPv4 zmapowane na IPv6 → IPv4, IPv6 → prefiks `/64`), więc `clientIp` go używa; adres pętli zwrotnej porównywany po normalizacji (`::ffff:127.0.0.1` też się liczy).
  - Po review Fable: limit 60 na minutę liczony na klienta dla wszystkich limitowanych tras razem (`generateKey` bez nazwy trasy; domyślnie throttler liczy każdą trasę osobno). Okna `NewPlacesQuota` to okna UTC jak w budżecie (minuta, godzina, doba), więc jeden klient bierze najwyżej 300 z doby budżetu; okna liczone od pierwszego pobrania klienta pozwalałyby na 600 na styku. Ponad 10 000 śledzonych klientów nowi dzielą jeden wspólny wpis z limitem minutowym i godzinowym (dobę ogranicza budżet) zamiast odmowy: zalew adresów nie zamyka nowych miejsc wszystkim nowym użytkownikom na resztę doby (najwyżej na godzinę po jego końcu), a pamięć i koszt źródła dalej są ograniczone. Jeden limit 60 na minutę dla wszystkich tras dzielą też użytkownicy za jednym NAT-em: front w etapie 2 musi opóźniać wyszukiwanie przy pisaniu (debounce); przed zadaniem 8 sprawdzić, czy 60 wystarcza. Wpisy z poprzedniej doby UTC czyszczone przy `take` (raz na minutę, a przy pełnej mapie od razu).
  - `NewPlacesQuota` jeszcze niezarejestrowane w module: zadanie 8 rejestruje je przez `useFactory` (domyślne parametry konstruktora nie są wstrzykiwalne) i czyta IP raz na początku obsługi zapytania (`currentRequest()?.clientIp ?? 'unknown'`); `fn` w `onceForRequest` musi być synchroniczne. Sprawdzenie na produkcji przechodzi do zadania 8 i blokuje jego deploy: do tego czasu jedyna trasa, `/api/health`, nie jest limitowana, a guard nie działa dla tras, których nie ma (404). Jeśli przed Apache stałby jeszcze jeden serwer, ostatni wpis `X-Forwarded-For` byłby adresem serwera i wszyscy dzieliliby jeden limit: to właśnie ma wykazać to sprawdzenie. 429 throttlera nie ma jeszcze pola `error` (uzupełni filtr z zadania 8).

### Zadanie 8: Endpointy `places/search` i `forecast`

**Gałąź:** `feat/api-endpoints`. Po zadaniach 3, 6, 7.

**Pliki:**
- Nowe: `apps/api/src/places/places.controller.ts`, `apps/api/src/places/places.service.ts`, `apps/api/src/forecast/forecast.controller.ts`, `apps/api/src/forecast/forecast.service.ts`, `apps/api/src/http/api-exception.filter.ts`, `apps/api/src/http/cache-headers.ts`, `apps/api/src/cache/cache-cleanup.service.ts`, `apps/api/test/forecast.e2e-spec.ts`, `apps/api/test/places.e2e-spec.ts`
- Modyfikacja: `apps/api/src/app.module.ts`, `apps/api/src/configure-app.ts` (globalny `StandardSchemaValidationPipe`, filtr wyjątków), `apps/api/src/health/health.controller.ts` (`Cache-Control: no-store`)

**Interfejsy:**
- Schematy zapytań trafiają do pipe'a przez metadane parametru `@Query`, tak jak wymaga `StandardSchemaValidationPipe` (sprawdzić w `standard-schema-validation.pipe.js`, zanim powstanie kontroler).
- `GET /api/forecast?lat&lon` → 200 `ForecastResponse`. Współrzędne do kluczy i do Open-Meteo po `roundToGrid`. `current` i `forecast` przez `CachedFetcher.get` równolegle, ze schematami wpisów złożonymi z części z zadania 1 (np. `{ location, current }`) i wspólnym `beforeLoad = onceForRequest(() => quota.take(clientIp))`, więc nowa kratka zużywa jedno pobranie z limitu. `meta.stale` = któryś z dwóch wpisów nieświeży.
- `GET /api/places/search?q&lang` → 200 `PlaceSearchResponse` (ten sam `beforeLoad`).
- filtr: `BudgetExhaustedError` → 503 `budget_exhausted` + `Retry-After` (sekundy do `retryAt`); `TooManyNewPlacesError` → 429 `too_many_new_places` + `Retry-After`; `UpstreamError('unavailable')` i `StorageUnavailableError` → 503 `source_unavailable`; `UpstreamError('bad_response')` → 502 `source_error`; każdy z nich z `Cache-Control: no-store`
- `CacheCleanupService`: co godzinę `store.deleteExpired(now, 1000)` i `budget.cleanup(now)`, timer z `unref`, zatrzymany przy zamykaniu aplikacji

- [x] **Krok 1:** testy e2e (supertest, prawdziwy `AppModule`, podmienione `OpenMeteoClient`, `BudgetService` i `CACHE_STORE` w pamięci):
  - `lat=50.06&lon=19.94` → 200, `hourly.length === 48`, `daily.length === 16`, klient wywołany z `50.1, 19.9`; drugie zapytanie z `lat=50.11&lon=19.91` nie woła klienta (ta sama kratka)
  - `Cache-Control` świeżej odpowiedzi to `public, max-age=` z mniejszą z dwóch wartości; odpowiedź ma `ETag`
  - `lat=`, `lat=abc`, `lat=1&lat=2`, `lat=91`, brak `lon` → 400
  - klient rzuca `UpstreamError('unavailable')`, cache pusty → 503 `source_unavailable`; ten sam błąd przy nieświeżym wpisie → 200 i `meta.stale === true`
  - klient rzuca `BudgetExhaustedError` z `retryAt` za 30 s → 503 `budget_exhausted`, `Retry-After: 30`
  - 11 różnych kratek z jednego IP w minucie → pierwsze 10 daje 200, 11. dostaje 429 `too_many_new_places`, a klient Open-Meteo nie jest dla niej wywołany; kratka już w cache dalej daje 200
  - 429 throttlera ma pola `statusCode`, `error`, `message` (pasuje do `apiErrorSchema`)
  - magazyn, którego `get` rzuca `StorageUnavailableError` → 503 `source_unavailable` w mniej niż 3 s; `/api/health` dalej odpowiada
  - `places/search?q=Kraków&lang=pl` → 200 z wynikami; `q=a` → 400; `lang=de` → 400
- [x] **Krok 2:** testy → FAIL; implementacja; testy zielone.
- [x] **Krok 3:** w DDEV na prawdziwym Open-Meteo: `curl https://weatherhub.ddev.site/api/forecast?lat=51.11&lon=17.03` zwraca prognozę dla Wrocławia, drugie wywołanie nie zwiększa `upstream_budget`.
- [x] **Krok 4:** gate, Fable, commit `feat(api): serve forecast and place search from cache`, PR. Po deployu: `curl` prognozy na produkcji i jeden wiersz budżetu w bazie.
  - Wynik (po deployu, PR #29): prognoza dla Wrocławia 200 (0,40 s, potem 0,17 s z cache: ten sam `ETag` i `forecastFetchedAt`, `public, max-age=899`), 48 godzin i 16 dni; wyszukiwanie `Wrocław` działa; `lat=999` → 400. 61 zapytań z różnymi podrobionymi `X-Forwarded-For` dało 429 przy 61., więc limit liczy prawdziwe IP (przed Apache nie ma innego proxy). Poprawka z review DeepSeeka (miękki dywiz i znaki kierunku w `stripInvisible`) przeszła do zadania 9.
  - Wynik (przed deployem): w DDEV prognoza dla Wrocławia z prawdziwego Open-Meteo w 0,33 s, drugie wywołanie z cache w 6 ms; budżet 3,6 (bieżące 1 + prognoza 1,6 + wyszukiwanie 1, bo geokodowanie nie wysyła kosztu). `ForecastService` i `PlacesService` czytają IP raz na początku (`currentRequest()?.clientIp ?? 'unknown'`) i tworzą jedno `onceForRequest` na zapytanie. Wyszukiwanie: klucz i zapytanie do źródła po `normalizeQuery` (trim, zwinięte spacje, NFC, małe litery), `max-age` najwyżej doba. Filtr loguje tylko nazwę błędu, rodzaj, kod i status (bez treści i `cause`); nieznany błąd → 500 z ogólnym komunikatem. Odpowiedź 503 zdrowia zostaje w swoim kształcie (ciało bez `statusCode` filtr przepuszcza). `NewPlacesQuota` jedno na aplikację (`useFactory`). Po review Fable: w logach z nieznanego błędu tylko ramki stosu (komunikat bywa wielowierszowy, np. zapytanie z parametrami), testy sprawdzają treść logów; `q` bez znaków sterujących i z co najmniej 2 widocznymi znakami (schemat w shared), `normalizeQuery` usuwa znaki zerowej szerokości i robi małe litery przed NFC; pierwsze sprzątanie minutę po starcie. Świadomie zostaje: nieudane pobranie (źródło nie działa, budżet wyczerpany) też zużywa limit nowych miejsc klienta, więc przy awarii po 10 próbach w minucie dostaje 429 zamiast 503 (i tak błąd, a limit chroni budżet); pusty wynik wyszukiwania jest w cache 30 dni jak każdy inny (przejściowa pusta odpowiedź źródła jest mało prawdopodobna, a literówki dają pusty wynik poprawnie); ostrzeżenie w logu przy każdym 503 ze źródła lub bazy, próbkowanie ewentualnie w zadaniu 10. Ze strony `ddev.site` router przekierowuje na `localhost`, więc sprawdzenie szło z kontenera na `127.0.0.1:3001`.

### Zadanie 9: Dokumentacja OpenAPI

**Gałąź:** `feat/api-docs`. Po zadaniu 8.

**Pliki:**
- Nowe: `apps/api/src/docs/openapi.ts`, `apps/api/test/docs.e2e-spec.ts`
- Modyfikacja: `apps/api/src/configure-app.ts`, kontrolery (`@ApiTags`, `@ApiQuery`, `@ApiOkResponse` z `$ref` do komponentów, opisy odpowiedzi 400/429/502/503), `scripts/deploy/smoke.sh` i `scripts/deploy/smoke.test.mjs` (sprawdzenia z „Decyzji Claude'a”)

**Interfejsy:**
- `setupOpenApi(app: INestApplication): void`: `DocumentBuilder` (tytuł „WeatherHub API”, wersja z `package.json`), komponenty `ForecastResponse`, `PlaceSearchResponse`, `ApiError` z `z.toJSONSchema(..., { target: 'openapi-3.0' })`, UI pod `docs`, JSON pod `docs-json` (oba z globalnym prefiksem, bez throttlera)

- [x] **Krok 1:** test e2e: `/api/docs-json` → 200, `paths` ma `/api/forecast` i `/api/places/search`, `components.schemas.ForecastResponse.properties.daily` istnieje; `/api/docs` → 200 HTML.
- [x] **Krok 2:** instalacja `@nestjs/swagger` (za zgodą); testy → FAIL; implementacja; testy zielone; `pnpm test:scripts` zielone.
- [x] **Krok 3:** w DDEV `https://weatherhub.ddev.site/api/docs` pokazuje UI, „Try it out” działa dla obu endpointów.
- [x] **Krok 4:** gate, Fable, commit `feat(api): publish OpenAPI docs at /api/docs`, PR. Po deployu: `/api/docs` na produkcji przez proxy `.htaccess`.
  - Wynik (po deployu, PR #32): `/api/docs` i `/api/docs/` 200 HTML, pliki UI 200 (bundle 1,7 MB w 0,48 s), `/api/docs/package.json` JSON 404, `/api/docs-json` 200 z trzema ścieżkami i trzema komponentami (wersja 0.1.0), `lat=999` 400, wyszukiwanie z miękkim dywizem 200; smoke po deployu z nowymi sprawdzeniami zielony. Uwaga DeepSeeka o budowaniu dokumentu przy każdym zapytaniu nietrafna (`getBuiltDocument` go zapamiętuje; zmierzone: jedno zbudowanie na 6 zapytań).
  - Wynik (przed deployem): `@nestjs/swagger` 12.1.3 sam zamienia schematy z `@Query({ schema })` na parametry (Standard Schema → OpenAPI 3.0), więc `@ApiQuery` niepotrzebne; opisy i przykłady parametrów z `.meta()` w shared (klucz `example`, bo Zod gubi `examples` na polach z transformacją). Komponenty `ForecastResponse`, `PlaceSearchResponse`, `ApiError` z `z.toJSONSchema(..., { io: 'output' })`, trasy odwołują się przez `$ref`; wersja dokumentu z `AppConfig` (ta sama co w `/api/health`). Dokument budowany przy pierwszym zapytaniu i trzymany; tylko JSON (bez `docs-yaml`). `/api/health` też opisane (tag i odpowiedzi 200/503, bez schematu, bo `HealthResponse` nie ma schematu Zod). W DDEV przez proxy Nuxta: UI, pliki JS i oba endpointy 200. Pakiet wydania większy o ok. 33 MB (`swagger-ui-dist`, `es-toolkit`). `stripInvisible` usuwa też U+00AD, U+200E, U+200F, U+061C (obietnica z PR #29) oraz osadzenia i izolaty kierunku (U+202A–202E, U+2066–2069). Po review Fable: pod `/api/docs/` tylko pliki, które ładuje UI (reszta `swagger-ui-dist`, np. `package.json` i mapy źródeł, to JSON 404); osobne opisy `Retry-After` dla 429 (zawsze) i 503 (tylko `budget_exhausted`); opisy `Cache-Control` z `no-cache` przy nieświeżych danych. Świadomie zostaje: `check_validation` w `smoke.sh` liczy się do limitu 60 na minutę (jedno zapytanie na deploy, opisane w komentarzu); smoke nie sprawdza plików UI (dokument JSON wystarcza, awaria samego UI nie powinna cofać deployu); 500 nieopisane w dokumentacji.

### Zadanie 10: Obserwowalność

**Gałąź:** `feat/api-observability`. Po zadaniu 9 (oba zmieniają `configure-app.ts` i kontrolery).

**Pliki:**
- Nowe: `apps/api/src/observability/request-log.middleware.ts`, `apps/api/src/observability/metrics.service.ts`, `apps/api/src/observability/status.controller.ts`, `apps/api/src/observability/request-log.middleware.spec.ts`, `apps/api/src/observability/metrics.service.spec.ts`, `apps/api/test/status.e2e-spec.ts`, `packages/shared/src/status.ts` (+ test)
- Modyfikacja: `apps/api/src/main.ts` (`ConsoleLogger` z `json: true`, bez nowej zależności), `apps/api/src/app.module.ts`, `apps/api/src/configure-app.ts`, `apps/api/src/docs/openapi.ts` (komponent `StatusResponse`), `packages/shared/src/index.ts`, `apps/api/src/open-meteo/open-meteo.client.ts` (liczy wywołania i błędy), `apps/api/src/budget/budget.service.ts` (`usage(now)`), usługi prognozy i wyszukiwania (zgłaszają wynik cache), `apps/api/src/http/api-exception.filter.ts` (wynik `error`)

**Interfejsy:**
- Log JSON, jedna linia na zapytanie, po zakończeniu odpowiedzi; `ConsoleLogger` z `json: true` wkłada nasz obiekt do pola `message`: `{ requestId, method, route, status, durationMs, cache }`. Linia „Listening on …”, której szuka watchdog i CI, dalej zawiera ten tekst (sprawdzić `grep` w `ensure-api.sh` i `ci.yml`). `requestId` z `RequestContext` (zadanie 7). `route` to wzorzec trasy (np. `/api/places/search`), bez query string i bez IP. `cache` (w `res.locals.cache`): przy dwóch wpisach gorszy wynik (`miss` > `stale` > `hit`), `error`, gdy zapytanie skończyło się błędem źródła lub bazy, albo brak pola.
- `X-Request-Id` w każdej odpowiedzi: `requestId` z kontekstu.
- `type CacheOutcome = 'hit' | 'miss' | 'stale' | 'error'`; `class MetricsService { recordCache(kind: 'current' | 'forecast' | 'search', outcome: CacheOutcome): void; recordUpstream(ok: boolean): void; recordBudgetRejection(): void; snapshot(): MetricsSnapshot }`. Liczniki w pamięci od startu procesu. Zgłaszają je usługi prognozy i wyszukiwania (znają rodzaj wpisu), nie `CachedFetcher`.
- `BudgetService.usage(now: Date): Promise<{ windows: Record<WindowKind, { used: number; limit: number }>; blockedUntil: Date | null }>`
- `GET /api/status` → 200 `StatusResponse` (schemat Zod w shared): `{ version, uptimeSeconds, memoryRssMb, cache: { current|forecast|search: { hit, miss, stale, error } }, upstream: { calls, errors, budgetRejections }, budget: { minute|hour|day|month: { used, limit } } | null, blockedUntil: string | null }`. `budget: null`, gdy baza nie odpowiada (status i tak 200). `Cache-Control: no-store`, objęty throttlerem. `/api/health` bez zmian: zostaje lekki dla watchdoga i `smoke.sh`.

- [x] **Krok 1:** testy:
  - middleware: zapytanie `GET /api/places/search?q=Kraków` daje log z `route: '/api/places/search'`, bez `Kraków` i bez IP w całej linii; odpowiedź ma `X-Request-Id` w formacie UUID, a ten sam identyfikator jest w logu; status 400 też trafia do logu
  - `MetricsService`: liczniki rosną osobno dla `current`, `forecast` i `search`; `snapshot()` zwraca kopię, której zmiana nie wpływa na liczniki
  - e2e `/api/status`: po jednym chybieniu i jednym trafieniu prognozy `cache.forecast` ma `{ miss: 1, hit: 1 }`; `BudgetService.usage` rzuca `StorageUnavailableError` → 200 i `budget: null`; odpowiedź pasuje do `statusResponseSchema`
- [x] **Krok 2:** testy → FAIL; implementacja; testy zielone.
- [x] **Krok 3:** w DDEV: log API to linie JSON, a `/api/status` po kilku zapytaniach pokazuje trafienia, chybienia i zużycie budżetu.
  - Wynik (przed deployem): w DDEV każda odpowiedź ma `X-Request-Id`, log to linie JSON (`{"level","pid","timestamp","message":{requestId,method,route,status,durationMs,cache},"context":"Request"}`), linia „Listening on 127.0.0.1:3001 (pid …)” dalej jest w surowym tekście; `/api/status` po dwóch nieświeżych prognozach pokazał `stale: 2`, 2 wywołania odświeżenia w tle (koszt 2,6) i RSS ok. 124 MB (serwer deweloperski z `--watch`). Odstępstwa od planu: test logu jest w `test/request-log.e2e-spec.ts` (potrzebuje całej aplikacji); `AppLogger` (podklasa `ConsoleLogger`) dokłada `requestId` do każdej linii logowanej w trakcie zapytania, więc ostrzeżenie o źródle da się połączyć z linią zapytania; `route` to wzorzec trasy, `*path` dla trasy 404 Nesta i `null` dla plików Swagger UI (bez trasy); `aborted: true` i `status: null`, gdy klient rozłączył się przed odpowiedzią; wynik cache trzymany w `RequestContext` (nie w `res.locals`, bo usługi nie mają `res`), więc filtr błędów bez zmian; kolejność `error > refused > miss > stale > hit`, gdzie `refused` (po review Fable) to odmowa z naszych limitów (budżet, blokada 429, limit nowych miejsc klienta), a `error` to awaria źródła lub bazy, osobno w logu i licznikach; `upstream.calls` to zakończone wywołania wysłane do źródła, `budgetRejections` to odmowy z budżetu lub blokady 429 przed wysłaniem (429 od samego źródła to `errors`). Próbkowanie ostrzeżeń niepotrzebne: zapytanie i tak daje jedną linię, ostrzeżenie dokłada drugą. Świadomie zostaje: rozmiar logu rośnie z ruchem (ok. 200 B na zapytanie, także 429 i 404), a `ensure-api.sh` przycina go do 5 MB tylko przy starcie i co 15 minut z crona, więc między uruchomieniami plik może chwilowo urosnąć (przy 100 zapytaniach na sekundę ok. 20 MB); `logs/api.log` ma też tekstowe linie `[ensure-api]` (do opisania w README w zadaniu 11); `/api/status` publiczne (wersja, RSS, budżet, dwa zapytania do bazy, limit 60 na minutę). `/api/status` w dokumentacji z komponentem `StatusResponse` i tylko błędem 429.
- [x] **Krok 4:** gate, Fable, commit `feat(api): add JSON request logs and a status endpoint`, PR. Po deployu: `/api/status` na produkcji i linie JSON w `logs/api.log` (limit rozmiaru logu w `ensure-api.sh` bez zmian).
  - Wynik (po deployu, PR #33): `/api/status` 200 z `no-store` (RSS 118,9 MB 19 s po starcie, prognoza Wrocławia podana jako `stale` i odświeżona w tle: 2 wywołania, koszt 2,6), `X-Request-Id` dochodzi przez proxy Apache, `logs/api.log` ma linie JSON (health, 404 `*path`, docs-json i 400 ze smoke testu, prognoza z `cache: stale`), watchdog zobaczył „Listening on” i zgłosił „API is up”. DeepSeek: approve bez uwag (odpowiedź na „Not checked” w PR).

### Zadanie 11: Domknięcie etapu

**Gałąź:** `chore/stage-1-wrap-up`. Po zadaniach 9, 10.

**Pliki:**
- Modyfikacja: `apps/api/vitest.config.ts` (próg 80% linii), `.github/workflows/ci.yml` (usunięty komentarz „No coverage threshold until stage 1”), `README.md` (sekcje „API”, „Caching and call budget”, „Observability”, „Scaling”), `.claude/docs/master-plan.md` (etap 1 zrobiony, decyzja o cache zamiast „w projekcie etapu 1”), `.claude/docs/plans/2026-12-15-etap-0-fundamenty.md` (Q5: wynik pomiaru pamięci)

- [x] **Krok 1:** próg 80% linii w `test:coverage:all` (API, `unit` + `int`, w CI) i w `packages/shared` zielony (brakujące testy dopisane w tym zadaniu).
- [x] **Krok 2:** pomiar pamięci: zbudowane API lokalnie z flagami z `ensure-api.sh`, `pnpm dlx autocannon` (za zgodą) z 20 połączeniami przez 60 s na prognozę z cache, z różnym `X-Forwarded-For` w każdym zapytaniu (połączenie z loopbacka, więc throttler liczy je osobno; kratka w cache, więc limit nowych miejsc nie działa); najwyższe RSS z `ps -o rss` poniżej 200 MB. Na produkcji tylko odczyt RSS (`/api/status`) po deployu i po dobie, bez testu obciążenia na współdzielonym serwerze. Wynik do planu etapu 0 (Q5).
- [x] **Krok 3:** README:
  - „API”: oba endpointy z przykładem i link do `/api/docs`
  - „Caching and call budget”: klucze, czasy ważności, stale-while-revalidate, progi, limit nowych miejsc
  - „Observability”: format logu, `X-Request-Id`, co pokazuje `/api/status`
  - „Scaling”: CDN przed API (gotowe nagłówki), Redis jako druga implementacja `CacheStore` przy wielu instancjach, odświeżanie z kolejki, własne pobieranie modeli (GRIB) i kiedy każdy krok ma sens
- [x] **Krok 4:** gate, Fable, commit `docs: close stage 1 with coverage threshold and scaling notes`, PR. Etap 1 zakończony, gdy `curl` prognozy na produkcji zwraca dane, a CI na `main` jest zielone. Wynik: PR #34 zmergowany 2026-12-17 po poprawkach z Fable i DeepSeeka (próg pokrycia tylko w łącznym przebiegu, opis 429 throttlera w README); pierwszy deploy padł na limicie czasu SSH z runnera, ponowienie przeszło; prognoza na produkcji 200, CI na `main` zielone. Etap 1 zrobiony.
  - Wynik (przed deployem): próg 80% linii flagą `--coverage.thresholds.lines=80` w skrypcie `test:coverage:all` (`unit` + `int`, 98,7%), lokalny `test:coverage` bez progu dla API, jak w zadaniu 2 (po review DeepSeeka; najpierw był w `vitest.config.ts`, więc obejmował też przebieg `unit`); `packages/shared` miał go już (100% linii), brakujących testów nie trzeba było dopisywać. Pomiar pamięci: najwyżej 187 MB, w drugiej minucie 190 MB, plateau (szczegóły w planie etapu 0, Q5). autocannon 8.0.0 instalowany tylko w `/tmp` kontenera DDEV (za zgodą), potem usunięty; skrypt obciążenia programowy (`setupRequest` z nowym `X-Forwarded-For` na zapytanie), bo CLI nie podmienia nagłówków. Odczyt RSS na produkcji po dobie: do zrobienia 2026-12-18 przez `/api/status`. README: sekcje „API”, „Caching and call budget”, „Observability”, „Scaling” (z wynikiem pomiaru).
