# Etap 1: Backend, rdzeń — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** API zwraca prognozę i wyniki wyszukiwania miejsc z Open-Meteo, z cache w bazie, budżetem wywołań, limitem zapytań na IP dokumentacją OpenAPI, logami JSON i stroną stanu `/api/status`.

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
- Throttler: **60 zapytań na minutę na IP** dla endpointów, które mogą pytać źródło.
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
- **Q9 Testy:** próg pokrycia 80% linii w `apps/api` i `packages/shared`. Klient Open-Meteo testowany na nagranych odpowiedziach, bez sieci. Pomiar pamięci pod obciążeniem (odłożony z etapu 0, Q5) w zadaniu 11.
- **Obserwowalność (rozmowa 2026-12-17):** logi JSON z identyfikatorem zapytania i wynikiem cache, liczniki w pamięci i `GET /api/status` ze stanem cache, źródła i budżetu (zadanie 10).
- **Skalowanie bez Redisa:** interfejs `CacheStore`, nagłówki `Cache-Control` (Express dokłada słaby `ETag` sam) i sekcja „Scaling” w README: CDN, Redis, wiele instancji, własne pobieranie modeli pogodowych i kiedy każdy krok ma sens.

## Decyzje Claude'a w tym planie (do korekty)

- Klucze cache z wersją kształtu: `current:v1:<lat>:<lon>`, `forecast:v1:<lat>:<lon>`, `search:v1:<lang>:<q>` (`q` po `trim`, zwinięciu spacji, NFC i `toLowerCase`). Zmiana kształtu danych to nowe `v2`, więc stare wpisy po prostu wygasają.
- Wartość z cache jest przy odczycie sprawdzana schematem Zod. Wpis, który nie pasuje (np. po wycofaniu deployu), liczy się jako brak wpisu, a nie błąd 500.
- Okno nieświeżych danych: bieżące i prognoza 48 h po wygaśnięciu, wyszukiwanie 30 dni. Starszych nie oddajemy; sprzątanie co godzinę (`setInterval` z `unref`) kasuje do 1000 wierszy po `stale_until` i liczniki budżetu starsze niż 2 miesiące.
- Bez pamięci podręcznej w procesie (LRU) w etapie 1: odczyt z bazy po kluczu głównym wystarcza. Wraca, jeśli pomiar w zadaniu 11 pokaże potrzebę.
- Baza niedostępna: budżetu nie da się sprawdzić, więc API nie pyta źródła (fail closed) i oddaje 503 `source_unavailable`. Throttler działa w pamięci, więc nadal chroni.
- Wywołanie Open-Meteo: limit czasu 5 s (`AbortSignal.timeout`), jedna próba, bez ponawiania (każde ponowienie kosztuje budżet). Szacowany koszt przed wywołaniem: prognoza 2, bieżące 1, wyszukiwanie 1; po odpowiedzi zapisujemy rzeczywisty koszt z `X-RateLimit-Cost` (brak nagłówka: szacunek).
- Wyszukiwanie liczy się do tego samego budżetu co prognoza (wspólny licznik w Open-Meteo jest niesprawdzony, więc liczymy ostrożnie).
- Błędy w formacie Nesta `{ statusCode, error, message }`: 400 walidacja, 429 throttler (z `Retry-After`), 503 `source_unavailable` albo `budget_exhausted` (z `Retry-After`), 502 `source_error` przy odpowiedzi 4xx od źródła innej niż 429.
- `Cache-Control`: świeże dane `public, max-age=<sekundy do wygaśnięcia>`, nieświeże `no-cache`, błędy i `/api/health` `no-store`, wyszukiwanie `public, max-age=86400`.
- `smoke.sh` po deployu nie pyta Open-Meteo (awaria źródła nie może cofać deployu): sprawdza `/api/docs-json` (200, są ścieżki `/api/forecast` i `/api/places/search`) i `/api/forecast?lat=999&lon=0` (400, działa walidacja).
- Gałęzie i PR-y po jednym na zadanie, jak w etapie 0. Zadanie 3 (migracje w deployu) musi wejść przed zadaniem 7, które pierwsze używa tabel na produkcji.

## Review Focus

1. **Złe parametry zapytania** (`lat=`, `lat=abc`, `lat=1&lat=2`, `lat=91`, `q=` ze spacjami): 400, nigdy prognoza dla 0,0 ani 500 (`z.coerce.number('')` daje 0, więc bez `coerce`). Test: zadanie 1 (schematy) i zadanie 7 (e2e).
2. **Wpis cache z innej wersji kodu** (inny kształt JSON po deployu albo wycofaniu): traktowany jak brak wpisu, aplikacja pobiera dane od nowa. Test: zadanie 4.
3. **Źródło nie działa, odpowiada 429 albo wisi:** są dane w cache, więc oddajemy je ze `stale: true`; nie ma, więc 503 z kodem błędu najpóźniej po ok. 6 s. Test: zadanie 6 (klient) i zadanie 7 (e2e).
4. **Wiele jednoczesnych zapytań o nowe miejsce:** jedno wywołanie Open-Meteo, wszyscy dostają ten sam wynik. Test: zadanie 4.
5. **Baza niedostępna:** prognoza daje 503 `source_unavailable` w mniej niż 3 s, `/api/health` dalej 503 `degraded`, proces żyje. Test: zadanie 7 (e2e z podmienionym magazynem, który rzuca).

---

## Zadania dla Łukasza

- [ ] **Z1. Zgoda na instalację** zależności z „Global Constraints” (pytam przy zadaniach 1, 2, 8, 9).
- [ ] **Z2. Zgoda na ponowne `install-server.sh`** na serwerze w zadaniu 3 (zmiana `remote.sh` i nagłówka `ensure-api.sh`), z kopią obecnych skryptów przed zmianą.

### Zadanie 1: Schematy Zod w `packages/shared`

**Gałąź:** `feat/shared-schemas`.

**Pliki:**
- Nowe: `packages/shared/src/grid.ts`, `packages/shared/src/places.ts`, `packages/shared/src/forecast.ts`, `packages/shared/src/errors.ts`, testy `*.test.ts` obok każdego, `packages/shared/vitest.config.ts` (próg pokrycia 80% linii)
- Modyfikacja: `packages/shared/src/index.ts`, `packages/shared/package.json` (`zod` w `dependencies`), `pnpm-workspace.yaml` (`zod` w `catalog`, żeby shared i api miały tę samą wersję)

**Interfejsy (produkuje):**
- `roundToGrid(value: number, step?: number): number` (domyślnie 0.1, bez `-0`), `gridKey(lat: number, lon: number): string` (np. `"50.1:19.9"`, zawsze z jedną cyfrą po przecinku)
- `latitudeParam`, `longitudeParam`: schematy dla wartości z query (string → number; pusty, nienumeryczny, tablica, poza zakresem → błąd)
- `forecastQuerySchema` → `{ lat: number; lon: number }`; `placeSearchQuerySchema` → `{ q: string; lang: 'pl' | 'en' }` (`q` 2–100 znaków po `trim`, `lang` domyślnie `'en'`)
- `placeSchema`/`Place`: `{ id: number; name: string; latitude: number; longitude: number; country: string | null; countryCode: string | null; admin1: string | null; admin2: string | null; timezone: string; population: number | null }`; `placeSearchResponseSchema`/`PlaceSearchResponse`: `{ results: Place[] }`
- `forecastResponseSchema`/`ForecastResponse`:
  - `location: { latitude, longitude, elevation, timezone, utcOffsetSeconds }`
  - `current: { time, temperature, apparentTemperature, humidity, precipitation, weatherCode, cloudCover, pressure, windSpeed, windDirection, isDay }`
  - `hourly: Array<{ time, temperature, precipitationProbability, precipitation, weatherCode, windSpeed }>` (48 pozycji)
  - `daily: Array<{ date, weatherCode, temperatureMax, temperatureMin, precipitationSum, precipitationProbabilityMax, sunrise, sunset, windSpeedMax, uvIndexMax }>` (16 pozycji)
  - `meta: { currentFetchedAt: string; forecastFetchedAt: string; stale: boolean }`
  - czasy jako lokalne ISO bez strefy, jak zwraca Open-Meteo przy `timezone=auto`; wartości liczbowe mogą być `null` (brak danych modelu)
- typy części: `ForecastLocation`, `ForecastCurrent`, `ForecastHour`, `ForecastDay` (eksportowane osobno)
- `apiErrorCode = 'source_unavailable' | 'budget_exhausted' | 'source_error'`

- [ ] **Krok 1:** testy:
  - `roundToGrid(50.06) === 50.1`, `roundToGrid(-0.04) === 0` (`Object.is(…, 0)`), `gridKey(50.06, 19.94) === '50.1:19.9'`
  - `forecastQuerySchema.safeParse({ lat: '', lon: '0' }).success === false`; to samo dla `'abc'`, `['1','2']`, `'91'`, `'-181'` (dla `lon`); `{ lat: '50.06', lon: '19.94' }` → `{ lat: 50.06, lon: 19.94 }`
  - `placeSearchQuerySchema`: `q: '  '` i `q: 'a'` → błąd; `q: ' Kraków '` → `'Kraków'`, `lang` brak → `'en'`, `lang: 'de'` → błąd
  - `forecastResponseSchema` przyjmuje przykładowy obiekt z `null` w wartościach i odrzuca brak `meta`
- [ ] **Krok 2:** `pnpm --filter @weatherhub/shared test` → FAIL.
- [ ] **Krok 3:** instalacja `zod` (za zgodą), implementacja według interfejsów.
- [ ] **Krok 4:** `pnpm --filter @weatherhub/shared test --coverage` zielone, pokrycie ≥ 80%.
- [ ] **Krok 5:** gate (`check:workspace`, `lint`, `format:check`, `type-check`, `test:coverage`, `build`), Fable (medium), commit `feat(shared): add zod schemas for places and forecast`, PR.

### Zadanie 2: Tabele i migracje Drizzle

**Gałąź:** `feat/api-migrations`. Po zadaniu 1.

**Pliki:**
- Nowe: `apps/api/drizzle.config.ts`, `apps/api/src/db/schema.ts`, `apps/api/src/db/storage-error.ts`, `apps/api/src/db/run-migrations.ts`, `apps/api/src/migrate.ts`, `apps/api/drizzle/*` (wygenerowane), `apps/api/src/db/schema.int-spec.ts`
- Modyfikacja: `apps/api/package.json` (`files: ["dist", "drizzle"]`, skrypty `db:generate`, `db:migrate`, `db:check`), `.github/workflows/ci.yml` (krok `db:check` w jobie `lint`)

**Interfejsy (produkuje):**
- tabela `cache_entries`: `cache_key varchar(191)` PK, `value json`, `fetched_at datetime(3)`, `fresh_until datetime(3)`, `stale_until datetime(3)` z indeksem
- tabela `upstream_budget`: `window_kind enum('minute','hour','day','month')`, `window_start datetime`, `cost decimal(12,4) default 0`, PK (`window_kind`, `window_start`)
- tabela `upstream_block`: `id tinyint` PK (zawsze 1), `blocked_until datetime(3)`
- `class StorageUnavailableError extends Error` (`apps/api/src/db/storage-error.ts`): każdy błąd bazy w `DbCacheStore` i `BudgetService` jest w nią opakowany (z `cause`), bez adresu bazy w komunikacie
- `runMigrations(db: MySql2Database, migrationsFolder: string): Promise<void>` (`migrate` z `drizzle-orm/mysql2/migrator`)
- `dist/migrate.js`: czyta `DATABASE_URL` przez `loadConfig`, uruchamia migracje z `../drizzle`, kończy kodem 0; przy błędzie wypisuje komunikat bez adresu bazy i kończy kodem 1; limit 60 s
- `db:check`: `drizzle-kit generate` nie tworzy nowego pliku (`git diff --exit-code -- drizzle` i brak nowych plików), czyli schemat i migracje są zgodne

- [ ] **Krok 1:** test `schema.int-spec.ts` (`test:int`): po `runMigrations` na pustej bazie istnieją trzy tabele; drugie uruchomienie nic nie zmienia; `INSERT … ON DUPLICATE KEY UPDATE cost = cost + 1.5` na `upstream_budget` daje sumę 3 po dwóch wywołaniach.
- [ ] **Krok 2:** `ddev exec pnpm --filter @weatherhub/api test:int` → FAIL.
- [ ] **Krok 3:** instalacja `drizzle-kit` (dev, za zgodą), schemat, `pnpm --filter @weatherhub/api db:generate`, przegląd wygenerowanego SQL (tylko trzy `CREATE TABLE`).
- [ ] **Krok 4:** `test:int` zielone w DDEV; `pnpm --filter @weatherhub/api build && node apps/api/dist/migrate.js` w DDEV kończy się kodem 0 dwa razy z rzędu; `db:check` zielone, a po ręcznej zmianie w `schema.ts` czerwone.
- [ ] **Krok 5:** gate, Fable, commit `feat(api): add cache and budget tables with drizzle migrations`, PR (CI uruchamia `test:int` z MariaDB 10.6).

### Zadanie 3: Migracje w deployu

**Gałąź:** `chore/deploy-migrations`. Po zadaniu 2, przed zadaniem 7.

**Pliki:**
- Modyfikacja: `scripts/deploy/server/remote.sh` (krok migracji w `deploy`), `scripts/deploy/server/ensure-api.sh` (tylko nagłówek: cron co 15 minut, odłożone z A2), `scripts/deploy/server.test.mjs`, `scripts/deploy/pack.sh` (sprawdza `api/dist/migrate.js` i `api/drizzle/`), `README.md` (sekcja „Deployment”: migracje i zasada „tylko dodające”)

**Interfejsy:**
- `remote.sh deploy`: po rozpakowaniu i sprawdzeniu plików, przed `switch_to`, uruchamia w katalogu `api/` nowego wydania `NODE_BIN` z flagami pamięci i `--env-file=$BASE/shared/.env` na `dist/migrate.js`, z `timeout 120`. Błąd → wydanie usunięte, `current` bez zmian, komunikat `remote: migrations failed; kept <id>`, kod ≠ 0.
- `rollback` i `restart` nie uruchamiają migracji.

- [ ] **Krok 1:** testy w `server.test.mjs` (fałszywe `dist/migrate.js` w paczce testowej): udany deploy uruchamia migrację raz i przed restartem API (kolejność z pliku znacznika); migracja z kodem 1 zostawia poprzednie `current` i działający stary proces; wydanie bez `dist/migrate.js` jest odrzucane.
- [ ] **Krok 2:** `pnpm test:scripts` → FAIL.
- [ ] **Krok 3:** implementacja.
- [ ] **Krok 4:** `pnpm test:scripts` zielone; gate; Fable.
- [ ] **Krok 5:** na serwerze tylko odczyt: `SHOW GRANTS` użytkownika bazy WeatherHub ma `CREATE` i `ALTER` (bez wypisywania hasła).
- [ ] **Krok 6:** commit `chore(deploy): run database migrations before switching releases`, push i PR (za zgodą). Po zielonym CI i review: kopia obecnych skryptów na serwerze, `install-server.sh` z tej gałęzi (Z2), od razu potem merge, żeby sumy kontrolne w `push.sh` się zgadzały. Po deployu z `main`: `remote.sh status` i tabele w bazie produkcyjnej (`SHOW TABLES`).

### Zadanie 4: Cache (`CacheStore`, `DbCacheStore`, `CachedFetcher`)

**Gałąź:** `feat/api-cache`. Po zadaniu 2.

**Pliki:**
- Nowe: `apps/api/src/cache/cache-store.ts`, `apps/api/src/cache/db-cache-store.ts`, `apps/api/src/cache/cached-fetcher.ts`, `apps/api/src/cache/cache.module.ts`, `apps/api/src/cache/cached-fetcher.spec.ts`, `apps/api/src/cache/db-cache-store.int-spec.ts`

**Interfejsy (produkuje):**
- `interface StoredEntry { value: unknown; fetchedAt: Date; freshUntil: Date; staleUntil: Date }`
- `interface CacheStore { get(key: string): Promise<StoredEntry | undefined>; set(key: string, entry: StoredEntry): Promise<void>; deleteExpired(now: Date, limit: number): Promise<number> }`, token `CACHE_STORE`
- `interface CachePolicy { freshMs: number; staleMs: number }`
- `interface CachedResult<T> { value: T; fetchedAt: Date; freshUntil: Date; stale: boolean }`
- `class CachedFetcher { constructor(store: CacheStore, clock: () => Date); get<T>(key: string, schema: z.ZodType<T>, policy: CachePolicy, load: () => Promise<T>): Promise<CachedResult<T>> }`:
  - świeży wpis → bez `load`
  - nieświeży (przed `staleUntil`) → od razu wpis ze `stale: true`, `load` w tle (błąd tylko w logu)
  - brak wpisu, wpis po `staleUntil` albo wartość niezgodna ze schematem → czeka na `load`, zapisuje, oddaje; błąd `load` przechodzi dalej
  - jedno `load` na klucz naraz (mapa obietnic, czyszczona w `finally`)
  - `StorageUnavailableError` z `store.get` przechodzi dalej (fail closed, patrz „Decyzje Claude'a”); błąd `store.set` po udanym `load` tylko w logu, wynik i tak wraca

- [ ] **Krok 1:** testy `cached-fetcher.spec.ts` (magazyn w pamięci, sztuczny zegar): świeży wpis nie woła `load`; nieświeży oddaje `stale: true` i woła `load` raz w tle, a następne zapytanie dostaje nową wartość; 10 równoległych `get` bez wpisu → `load` wywołane raz, wszyscy dostają ten sam wynik; wpis `{ foo: 1 }` niezgodny ze schematem → `load` i nadpisanie; `load` odrzuca przy braku wpisu → `get` odrzuca tym samym błędem, a następne `get` znowu woła `load`; błąd `load` w tle nie psuje odpowiedzi.
- [ ] **Krok 2:** test `db-cache-store.int-spec.ts`: `set` + `get` zwraca te same daty z dokładnością do ms; drugie `set` nadpisuje; `deleteExpired` usuwa tylko wiersze po `stale_until` i nie więcej niż `limit`.
- [ ] **Krok 3:** testy → FAIL; implementacja; testy zielone (`test` i `test:int` w DDEV).
- [ ] **Krok 4:** gate, Fable, commit `feat(api): add database cache with stale-while-revalidate`, PR.

### Zadanie 5: Budżet wywołań

**Gałąź:** `feat/api-budget`. Po zadaniu 2.

**Pliki:**
- Nowe: `apps/api/src/budget/budget-windows.ts`, `apps/api/src/budget/budget.service.ts`, `apps/api/src/budget/budget.module.ts`, `apps/api/src/budget/budget-windows.spec.ts`, `apps/api/src/budget/budget.service.int-spec.ts`

**Interfejsy (produkuje):**
- `BUDGET_LIMITS = { minute: 300, hour: 2500, day: 5000, month: 150000 } as const`
- `windowStart(kind: WindowKind, now: Date): Date`, `windowEnd(kind: WindowKind, now: Date): Date` (okna wg UTC)
- `blockedUntilFrom429(retryAfter: string | null, reason: string | null, now: Date): Date`: `Retry-After` w sekundach, jeśli jest; inaczej `reason` z „daily”/„hourly”/„minutely” (bez wielkości liter) → koniec tego okna; inaczej +1 h
- `class BudgetExhaustedError extends Error { retryAt: Date }`
- `class BudgetService { reserve(estimate: number, now: Date): Promise<void>` (rzuca `BudgetExhaustedError`, gdy blokada trwa albo którekolwiek okno przekroczyłoby próg; `retryAt` = koniec najbliższego pełnego okna albo blokady)`; record(cost: number, now: Date): Promise<void>` (upsert we wszystkich czterech oknach)`; block(until: Date): Promise<void>; cleanup(now: Date): Promise<void> }`

- [ ] **Krok 1:** testy `budget-windows.spec.ts`: początek i koniec okien dla `2026-12-31T23:59:59.500Z` (koniec miesiąca i roku); `blockedUntilFrom429('120', null, now)` = now + 120 s; `(null, 'Daily API request limit exceeded…', now)` = następna północ UTC; `(null, null, now)` = now + 1 h.
- [ ] **Krok 2:** testy `budget.service.int-spec.ts`: `record(299.5)` w minucie, potem `reserve(1)` → `BudgetExhaustedError` z `retryAt` = koniec minuty; `reserve(0.5)` przechodzi; po `block(+10 min)` `reserve(1)` rzuca z tym `retryAt`; `cleanup` usuwa okna starsze niż 2 miesiące.
- [ ] **Krok 3:** testy → FAIL; implementacja; testy zielone.
- [ ] **Krok 4:** gate, Fable, commit `feat(api): count Open-Meteo calls against a call budget`, PR.

### Zadanie 6: Klient Open-Meteo

**Gałąź:** `feat/api-open-meteo`. Po zadaniach 1, 5.

**Pliki:**
- Nowe: `apps/api/src/open-meteo/open-meteo.client.ts`, `apps/api/src/open-meteo/mappers.ts`, `apps/api/src/open-meteo/open-meteo.module.ts`, `apps/api/src/open-meteo/open-meteo.client.spec.ts`, `apps/api/src/open-meteo/mappers.spec.ts`, `apps/api/src/open-meteo/__fixtures__/{current-krakow,forecast-krakow,search-krakow-pl,search-empty}.json` (nagrane raz `curl`-em, 4 wywołania)

**Interfejsy (produkuje):**
- `class UpstreamError extends Error { kind: 'unavailable' | 'bad_response' }` (`unavailable`: sieć, limit czasu, 5xx; `bad_response`: 4xx inne niż 429 albo JSON niezgodny z oczekiwanym)
- `class OpenMeteoClient { constructor(budget: BudgetService, fetchFn = fetch, clock = () => new Date()); current(lat: number, lon: number): Promise<{ location: ForecastLocation; current: ForecastCurrent }>; forecast(lat: number, lon: number): Promise<{ location: ForecastLocation; hourly: ForecastHour[]; daily: ForecastDay[] }>; searchPlaces(q: string, lang: 'pl' | 'en'): Promise<Place[]> }`
- kolejność w każdym wywołaniu: `budget.reserve(szacunek)` → `fetch` z `AbortSignal.timeout(5000)` → `budget.record(X-RateLimit-Cost ?? szacunek)` (także przy błędzie HTTP, bo źródło je policzyło) → 429: `budget.block(blockedUntilFrom429(...))` i `BudgetExhaustedError`
- parametry (adres `https://api.open-meteo.com/v1/forecast`, zawsze `timezone=auto`):
  - bieżące: `current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m&forecast_days=1`
  - prognoza: `hourly=temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m&forecast_hours=48&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,precipitation_probability_max,sunrise,sunset,wind_speed_10m_max,uv_index_max&forecast_days=16`
  - wyszukiwanie: `https://geocoding-api.open-meteo.com/v1/search?name=<q>&count=10&language=<lang>&format=json`; brak pola `results` → `[]`
- `mappers.ts`: czyste funkcje z surowego JSON (sprawdzanego schematem Zod surowej odpowiedzi) na kształty z `@weatherhub/shared`

- [ ] **Krok 1:** testy `mappers.spec.ts` na nagraniach: 48 pozycji `hourly`, 16 `daily`, nazwy pól jak w `ForecastResponse`; wyszukiwanie „Kraków” po polsku zwraca miasto z `countryCode: 'PL'`; `search-empty` → `[]`.
- [ ] **Krok 2:** testy `open-meteo.client.spec.ts` (podmieniony `fetchFn` i `BudgetService`): koszt z nagłówka `X-RateLimit-Cost: 1.7142857` trafia do `record`; brak nagłówka → szacunek; 429 z `{"error":true,"reason":"Hourly API request limit exceeded…"}` → `block` do końca godziny i `BudgetExhaustedError`; 500 → `UpstreamError('unavailable')`; 400 → `UpstreamError('bad_response')`; `fetchFn`, który nigdy się nie kończy, przy sztucznych timerach po 5 s → `UpstreamError('unavailable')`; `reserve` rzuca → `fetchFn` nie zostaje wywołany.
- [ ] **Krok 3:** testy → FAIL; nagranie fikstur; implementacja; testy zielone.
- [ ] **Krok 4:** gate, Fable, commit `feat(api): add Open-Meteo client with recorded fixtures`, PR.

### Zadanie 7: Endpointy `places/search` i `forecast`

**Gałąź:** `feat/api-endpoints`. Po zadaniach 3, 4, 6.

**Pliki:**
- Nowe: `apps/api/src/places/places.controller.ts`, `apps/api/src/places/places.service.ts`, `apps/api/src/forecast/forecast.controller.ts`, `apps/api/src/forecast/forecast.service.ts`, `apps/api/src/http/api-exception.filter.ts`, `apps/api/src/http/cache-headers.ts`, `apps/api/src/cache/cache-cleanup.service.ts`, `apps/api/test/forecast.e2e-spec.ts`, `apps/api/test/places.e2e-spec.ts`
- Modyfikacja: `apps/api/src/app.module.ts`, `apps/api/src/configure-app.ts` (globalny `StandardSchemaValidationPipe`, filtr wyjątków), `apps/api/src/health/health.controller.ts` (`Cache-Control: no-store`)

**Interfejsy:**
- `GET /api/forecast?lat&lon` → 200 `ForecastResponse`. Współrzędne do kluczy i do Open-Meteo po `roundToGrid`. `meta.stale` = któryś z dwóch wpisów nieświeży.
- `GET /api/places/search?q&lang` → 200 `PlaceSearchResponse`.
- filtr: `BudgetExhaustedError` → 503 `budget_exhausted` + `Retry-After` (sekundy do `retryAt`); `UpstreamError('unavailable')` i `StorageUnavailableError` → 503 `source_unavailable`; `UpstreamError('bad_response')` → 502 `source_error`; każdy z nich z `Cache-Control: no-store`
- `CacheCleanupService`: co godzinę `store.deleteExpired(now, 1000)` i `budget.cleanup(now)`, timer z `unref`, zatrzymany przy zamykaniu aplikacji

- [ ] **Krok 1:** testy e2e (supertest, prawdziwy `AppModule`, podmienione `OpenMeteoClient`, `BudgetService` i `CACHE_STORE` w pamięci):
  - `lat=50.06&lon=19.94` → 200, `hourly.length === 48`, `daily.length === 16`, klient wywołany z `50.1, 19.9`; drugie zapytanie z `lat=50.11&lon=19.91` nie woła klienta (ta sama kratka)
  - `Cache-Control` świeżej odpowiedzi zaczyna się od `public, max-age=`; odpowiedź ma `ETag`
  - `lat=`, `lat=abc`, `lat=1&lat=2`, `lat=91`, brak `lon` → 400
  - klient rzuca `UpstreamError('unavailable')`, cache pusty → 503 `source_unavailable`; ten sam błąd przy nieświeżym wpisie → 200 i `meta.stale === true`
  - klient rzuca `BudgetExhaustedError` z `retryAt` za 30 s → 503 `budget_exhausted`, `Retry-After: 30`
  - magazyn, którego `get` rzuca `StorageUnavailableError` → 503 `source_unavailable` w mniej niż 3 s; `/api/health` dalej odpowiada
  - `places/search?q=Kraków&lang=pl` → 200 z wynikami; `q=a` → 400; `lang=de` → 400
- [ ] **Krok 2:** testy → FAIL; implementacja; testy zielone.
- [ ] **Krok 3:** w DDEV na prawdziwym Open-Meteo: `curl https://weatherhub.ddev.site/api/forecast?lat=51.11&lon=17.03` zwraca prognozę dla Wrocławia, drugie wywołanie nie zwiększa `upstream_budget`.
- [ ] **Krok 4:** gate, Fable, commit `feat(api): serve forecast and place search from cache`, PR. Po deployu: `curl` prognozy na produkcji i jeden wiersz budżetu w bazie.

### Zadanie 8: Limit zapytań na IP

**Gałąź:** `feat/api-throttler`. Po zadaniu 7.

**Pliki:**
- Nowe: `apps/api/src/http/client-ip.ts`, `apps/api/src/http/client-ip.spec.ts`, `apps/api/src/http/ip-throttler.guard.ts`, `apps/api/test/throttle.e2e-spec.ts`
- Modyfikacja: `apps/api/src/app.module.ts` (`ThrottlerModule`, 60 na 60 s, globalny guard), `apps/api/src/health/health.controller.ts` (`@SkipThrottle()`)

**Interfejsy:**
- `clientIp(remoteAddress: string | undefined, forwardedFor: string | string[] | undefined): string`: przy `127.0.0.1`, `::1` albo `::ffff:127.0.0.1` ostatnia niepusta wartość z `X-Forwarded-For` (po `trim`); w przeciwnym razie albo bez nagłówka: `remoteAddress ?? 'unknown'`
- `IpThrottlerGuard extends ThrottlerGuard` z `getTracker` opartym na `clientIp`

- [ ] **Krok 1:** testy `client-ip.spec.ts`: `('127.0.0.1', '1.1.1.1, 2.2.2.2')` → `'2.2.2.2'`; `('203.0.113.5', '1.1.1.1')` → `'203.0.113.5'`; `('::1', undefined)` → `'::1'`; `('127.0.0.1', ' , ')` → `'127.0.0.1'`.
- [ ] **Krok 2:** test e2e: 61. zapytanie z tym samym `X-Forwarded-For` w ciągu minuty → 429 z `Retry-After`; inny `X-Forwarded-For` przechodzi; `/api/health` nie jest limitowane.
- [ ] **Krok 3:** instalacja `@nestjs/throttler` (za zgodą); testy → FAIL; implementacja; testy zielone.
- [ ] **Krok 4:** gate, Fable, commit `feat(api): limit requests per client IP`, PR.

### Zadanie 9: Dokumentacja OpenAPI

**Gałąź:** `feat/api-docs`. Po zadaniu 7.

**Pliki:**
- Nowe: `apps/api/src/docs/openapi.ts`, `apps/api/test/docs.e2e-spec.ts`
- Modyfikacja: `apps/api/src/configure-app.ts`, kontrolery (`@ApiTags`, `@ApiQuery`, `@ApiOkResponse` z `$ref` do komponentów, opisy odpowiedzi 400/429/502/503), `scripts/deploy/smoke.sh` i `scripts/deploy/smoke.test.mjs` (sprawdzenia z „Decyzji Claude'a”)

**Interfejsy:**
- `setupOpenApi(app: INestApplication): void`: `DocumentBuilder` (tytuł „WeatherHub API”, wersja z `package.json`), komponenty `ForecastResponse`, `PlaceSearchResponse`, `ApiError` z `z.toJSONSchema(..., { target: 'openapi-3.0' })`, UI pod `docs`, JSON pod `docs-json` (oba z globalnym prefiksem)

- [ ] **Krok 1:** test e2e: `/api/docs-json` → 200, `paths` ma `/api/forecast` i `/api/places/search`, `components.schemas.ForecastResponse.properties.daily` istnieje; `/api/docs` → 200 HTML.
- [ ] **Krok 2:** instalacja `@nestjs/swagger` (za zgodą); testy → FAIL; implementacja; testy zielone; `pnpm test:scripts` zielone.
- [ ] **Krok 3:** w DDEV `https://weatherhub.ddev.site/api/docs` pokazuje UI, „Try it out” działa dla obu endpointów.
- [ ] **Krok 4:** gate, Fable, commit `feat(api): publish OpenAPI docs at /api/docs`, PR. Po deployu: `/api/docs` na produkcji przez proxy `.htaccess`.

### Zadanie 10: Obserwowalność

**Gałąź:** `feat/api-observability`. Po zadaniach 7, 8.

**Pliki:**
- Nowe: `apps/api/src/observability/request-log.middleware.ts`, `apps/api/src/observability/metrics.service.ts`, `apps/api/src/observability/status.controller.ts`, `apps/api/src/observability/request-log.middleware.spec.ts`, `apps/api/src/observability/metrics.service.spec.ts`, `apps/api/test/status.e2e-spec.ts`, `packages/shared/src/status.ts` (+ test)
- Modyfikacja: `apps/api/src/main.ts` (`ConsoleLogger` z `json: true`, bez nowej zależności), `apps/api/src/cache/cached-fetcher.ts` (zgłasza wynik do `MetricsService`), `apps/api/src/open-meteo/open-meteo.client.ts` (liczy wywołania i błędy), `apps/api/src/budget/budget.service.ts` (`usage(now)`), kontrolery prognozy i wyszukiwania (wynik cache w `res.locals.cache`)

**Interfejsy:**
- Log JSON, jedna linia na zapytanie, po zakończeniu odpowiedzi: `{ requestId, method, route, status, durationMs, cache }`. `route` to ścieżka bez query string (wpisane miasto i współrzędne nie trafiają do logu), bez IP. `cache`: `'hit' | 'miss' | 'stale' | 'error'` albo brak pola.
- `X-Request-Id` w każdej odpowiedzi: zawsze nowy `crypto.randomUUID()` (nagłówka z zewnątrz nie przyjmujemy).
- `type CacheOutcome = 'hit' | 'miss' | 'stale' | 'error'`; `class MetricsService { recordCache(kind: 'current' | 'forecast' | 'search', outcome: CacheOutcome): void; recordUpstream(ok: boolean): void; recordBudgetRejection(): void; snapshot(): MetricsSnapshot }`. Liczniki w pamięci od startu procesu.
- `BudgetService.usage(now: Date): Promise<Record<WindowKind, { used: number; limit: number }>>`
- `GET /api/status` → 200 `StatusResponse` (schemat Zod w shared): `{ version, uptimeSeconds, memoryRssMb, cache: { current|forecast|search: { hit, miss, stale, error } }, upstream: { calls, errors, budgetRejections }, budget: { minute|hour|day|month: { used, limit } } | null, blockedUntil: string | null }`. `budget: null`, gdy baza nie odpowiada (status i tak 200). `Cache-Control: no-store`, objęty throttlerem. `/api/health` bez zmian: zostaje lekki dla watchdoga i `smoke.sh`.

- [ ] **Krok 1:** testy:
  - middleware: zapytanie `GET /api/places/search?q=Kraków` daje log z `route: '/api/places/search'`, bez `Kraków` i bez IP w całej linii; odpowiedź ma `X-Request-Id` w formacie UUID, a ten sam identyfikator jest w logu; status 400 też trafia do logu
  - `MetricsService`: liczniki rosną osobno dla `current`, `forecast` i `search`; `snapshot()` zwraca kopię, której zmiana nie wpływa na liczniki
  - e2e `/api/status`: po jednym chybieniu i jednym trafieniu prognozy `cache.forecast` ma `{ miss: 1, hit: 1 }`; `BudgetService.usage` rzuca `StorageUnavailableError` → 200 i `budget: null`; odpowiedź pasuje do `statusResponseSchema`
- [ ] **Krok 2:** testy → FAIL; implementacja; testy zielone.
- [ ] **Krok 3:** w DDEV: log API to linie JSON, a `/api/status` po kilku zapytaniach pokazuje trafienia, chybienia i zużycie budżetu.
- [ ] **Krok 4:** gate, Fable, commit `feat(api): add JSON request logs and a status endpoint`, PR. Po deployu: `/api/status` na produkcji i linie JSON w `logs/api.log` (limit rozmiaru logu w `ensure-api.sh` bez zmian).

### Zadanie 11: Domknięcie etapu

**Gałąź:** `chore/stage-1-wrap-up`. Po zadaniach 8, 9, 10.

**Pliki:**
- Modyfikacja: `apps/api/vitest.config.ts` (próg 80% linii), `.github/workflows/ci.yml` (usunięty komentarz „No coverage threshold until stage 1”), `README.md` (sekcje „API”, „Caching and call budget”, „Scaling”), `.claude/docs/master-plan.md` (etap 1 zrobiony, link do tego planu, decyzja o cache zamiast „w projekcie etapu 1”), `.claude/docs/plans/2026-12-15-etap-0-fundamenty.md` (Q5: wynik pomiaru pamięci)

- [ ] **Krok 1:** `pnpm test:coverage` z progiem 80% zielone w `apps/api` i `packages/shared` (brakujące testy dopisane w tym zadaniu).
- [ ] **Krok 2:** pomiar pamięci: zbudowane API lokalnie z flagami z `ensure-api.sh`, `pnpm dlx autocannon -c 20 -d 60` (za zgodą) na prognozę z cache; najwyższe RSS z `ps -o rss` poniżej 200 MB. Na produkcji tylko odczyt RSS po deployu i po dobie (bez testu obciążenia na współdzielonym serwerze). Wynik do planu etapu 0 (Q5).
- [ ] **Krok 3:** README:
  - „API”: oba endpointy z przykładem i link do `/api/docs`
  - „Caching and call budget”: klucze, czasy ważności, stale-while-revalidate, progi
  - „Observability”: format logu, `X-Request-Id`, co pokazuje `/api/status`
  - „Scaling”: CDN przed API (gotowe nagłówki), Redis jako druga implementacja `CacheStore` przy wielu instancjach, odświeżanie z kolejki, własne pobieranie modeli (GRIB) i kiedy każdy krok ma sens
- [ ] **Krok 4:** gate, Fable, commit `docs: close stage 1 with coverage threshold and scaling notes`, PR. Etap 1 zakończony, gdy `curl` prognozy na produkcji zwraca dane, a CI na `main` jest zielone.
