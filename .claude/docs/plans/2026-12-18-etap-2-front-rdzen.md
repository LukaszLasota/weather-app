# Etap 2: Front, rdzeń — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** używalna aplikacja bez konta: wyszukiwarka z podpowiedziami, „Moja lokalizacja”, strona miejsca (teraz, 48 godzin z wykresem, 16 dni, słońce), lista „Twoje miejsca” w przeglądarce, PL/EN, jednostki, tryb ciemny, strona „Źródła danych” i stopka.

**Architektura:** Nuxt 4 budowany statycznie (`nuxt generate`). Strony bez danych (`/pl/`, `/en/`, `/pl/sources`, `/en/sources`) są prerenderowane, a strona miejsca to trasa dynamiczna obsługiwana przez `200.html`. Dane pobiera przeglądarka z naszego `/api` (typy z `@weatherhub/shared`, bez walidacji Zod na froncie). Ustawienia i miejsca gościa są w `localStorage` za Pinią. Własny design system: Reka UI (zachowanie i dostępność) plus Tailwind 4 (wygląd) i tokeny z makiet.

**Stos:** Nuxt 4.7, Vue 3.5, `@nuxtjs/i18n` 10.8, `reka-ui` 2.12, `pinia` 4 + `@pinia/nuxt` 1.0, `echarts` 6.1 + `vue-echarts` 8.4, `@nuxtjs/storybook` 11, Tailwind 4, Vitest + `@nuxt/test-utils` 4.5 + happy-dom, `axe-core` 4.14 (dev).

**Spec:**
- [../master-plan.md](../master-plan.md): wiersz „2 Front: rdzeń”.
- [../open-questions.md](../open-questions.md): pytania 6c, 7, 8 i 9.
- Makiety zaakceptowane 2026-12-15 (canvas „WeatherHub”, ekrany Start i Prognoza).
- Decyzje Q1–Q13 z rozmowy 2026-12-18 (sekcja „Decyzje” niżej).

## Global Constraints

- Obowiązuje wszystko z „Global Constraints” etapów 0 i 1: Node ≥ 24.15, TypeScript 6.0.x, ESM, sekrety i dane serwera nigdy w repo. Gałąź z `main` i PR na każde zadanie. Kod i commity po angielsku. Przed instalacją pytamy.
- **Każdy merge do `main` wdraża na produkcję.** Każde zadanie zostawia działającą stronę, a `smoke.sh` musi przejść, bo inaczej deploy się wycofa.
- Produkcja statyczna, bez SSR. Dane z API pobiera przeglądarka.
- Dostępność WCAG 2.1 AA:
  - kontrast tekstu ≥ 4,5:1, elementów interfejsu ≥ 3:1, w obu motywach;
  - cele dotyku ≥ 44 × 44 px (jak w makietach);
  - pełna obsługa klawiaturą i widoczny fokus;
  - link „Przejdź do treści”;
  - `lang` strony zgodne z językiem;
  - `prefers-reduced-motion` wyłącza animacje;
  - wykres ma podsumowanie tekstowe i tabelę.
- Przeglądarka nie łączy się z niczym poza naszą domeną: fonty z własnego serwera, bez Google Fonts i bez analityki. Geolokalizacja tylko po kliknięciu.
- Każdy tekst widoczny dla użytkownika jest w `i18n/locales/pl.json` i `en.json`. Test pilnuje, że oba pliki mają te same klucze.
- API zostaje metryczne. Przelicza front: °C/°F oraz km/h, m/s, mph. Opad zawsze w mm.
- Liczby i daty formatowane przez `Intl` w języku strony (PL: `6,8 °C`).
- Godziny prognozy pokazywane w czasie lokalnym miejsca, nie przeglądarki.
- Podpis Open-Meteo (CC BY 4.0) w stopce każdej strony i na stronie „Źródła danych”.
- ECharts tylko na stronie miejsca, ładowany leniwie, poza pierwszym ładowaniem strony startowej.
- Klucze `localStorage` z prefiksem i wersją: `weatherhub:settings:v1`, `weatherhub:places:v1`, `weatherhub:last-place:v1`.
- Nowe zależności (zgoda z 2026-12-18, Q13):
  - `@nuxtjs/i18n`, `reka-ui`, `pinia` z `@pinia/nuxt`, `echarts` z `vue-echarts`;
  - `@nuxtjs/storybook` ze `storybook` (dev), `axe-core` (dev).

  Wszystko spoza tej listy wymaga osobnej zgody, także fonty (Z2).

## Decyzje (rozmowa 2026-12-18, Q1–Q13)

- **Q1 Zakres:**
  - **Start:** wyszukiwarka, „Moja lokalizacja”, karta „Teraz” i „Twoje miejsca”. Blok „Dziś na tle 30 lat” i paski ocieplenia dochodzą w etapie 3.
  - **Prognoza:** teraz, 48 godzin, 16 dni, „Słońce” i „Dodaj do moich miejsc”. Bez odznaki „od normy” (etap 3) i bez IMGW, GIOŚ i wodowskazu (etap 4).
  - „Zaloguj” ukryty do etapu 5.
- **Q2 Makiety:** wersje etapu 2 i nowe ekrany powstają w tym samym canvasie i są akceptowane przed kodem widoków (zadanie 1).
- **Q3 Adresy:** prefiks języka w każdym adresie (`strategy: 'prefix'`). Ścieżki są te same w obu językach: `/pl/place/…` i `/en/place/…`.
- **Q4 i Q10 Strona `/`:**
  - własne statyczne `index.html` ze skryptem: ciasteczko `i18n_redirected`, potem `navigator.language`, potem przejście na `/pl/` albo `/en/`;
  - dodatkowo reguła 302 w `.htaccess` (`Accept-Language` i ciasteczko, z `Vary`), sprawdzona na serwerze. Zostaje, jeśli LiteSpeed ją obsługuje.
- **Q5 Miejsce w adresie:**
  - `/pl/place/3094802-krakow`: id z GeoNames i nowy endpoint `GET /api/places/:id?lang=` (cache 30 dni);
  - „Moja lokalizacja” to `/pl/place/@50.06,19.94` z podpisem „Twoja lokalizacja”.
  - Prośba Łukasza (2026-12-18): po „Moja lokalizacja” nagłówek ma pokazywać najbliższe miasto lub miejscowość, nie „Moja lokalizacja”. Źródło jak w `master-plan.md` („Nazwa miejsca po kliknięciu”): własna tabela GeoNames i najbliższe miejsce do punktu (Open-Meteo nie ma wyszukiwania odwrotnego). Termin: zadanie 11 (zgoda 2026-12-18).
- **Q6 i Q9 Bieżące warunki:** dochodzą porywy (`wind_gusts_10m`), wypada zachmurzenie (`cloud_cover`). Zostaje 10 zmiennych i koszt 1,0. Widzialności nie ma.
- **Q7 „Twoje miejsca”:**
  - `localStorage`, najwyżej 20 miejsc w kolejności dodania;
  - każda karta pobiera swoją prognozę (z cache API);
  - przeciąganie kart dopiero w etapie 5.
- **Q8 Storybook:** w tym etapie, tylko dla komponentów design systemu, budowany w CI. Publiczny od wydania po etapie 3.
- **Q11 Zapis ustawień i motyw:** własny composable do `localStorage` zamiast `pinia-plugin-persistedstate`. Tryb ciemny przez skrypt inline w `<head>` (bez mignięcia), domyślnie według systemu. Bez `@nuxtjs/color-mode`.
- **Q12 Wykres:** ECharts z `aria` i `decal`, ładowany leniwie, z podsumowaniem tekstowym i przyciskiem „Pokaż jako tabelę”.
- **Q13:** zgoda na zależności z „Global Constraints”.

## Decyzje Claude'a w tym planie (do korekty)

- **Nawigacja w etapie 2:** Start, Prognoza, Źródła danych. „Prognoza” prowadzi do ostatnio oglądanego miejsca i jest ukryta, dopóki go nie ma. Klimat i Mapa wchodzą razem ze swoimi etapami.
- **Pobieranie danych:** `useFetch`/`$fetch` z `server: false` (strona statyczna). Odpowiedzi przechodzą tylko przez typy z `@weatherhub/shared`, bo API już waliduje swoje wyjście, a Zod na froncie to dodatkowe kilkadziesiąt kB.
- **Błędy API dla użytkownika** (`ApiFailure.kind`):
  - `rate_limited`: 429, z `Retry-After`;
  - `unavailable`: 503 `source_unavailable` albo `budget_exhausted`;
  - `not_found`: 404;
  - `network`: brak odpowiedzi;
  - `unknown`: reszta.

  Każdy ma tekst w i18n i przycisk „Spróbuj ponownie”. Gdy `meta.stale` jest prawdą, pokazujemy komunikat „Dane z HH:MM, źródło chwilowo nie odpowiada”.
- **Czas lokalny:** łańcuchy z API (`2026-12-17T15:00`) formatujemy przez `Date.UTC(...)` i `Intl` z `timeZone: 'UTC'`. Strefa przeglądarki nie wpływa więc na wynik. „Teraz” na wykresie liczymy z `utcOffsetSeconds` miejsca.
- **Wyszukiwarka:**
  - Combobox z Reka UI z `ignore-filter`, czeka 300 ms, minimum 2 znaki;
  - poprzednie zapytanie przerywane `AbortController`, więc starsza odpowiedź nigdy nie nadpisze nowszej;
  - liczba wyników ogłaszana przez region `aria-live`.
- **„Moja lokalizacja”:** `navigator.geolocation` z limitem 10 s. Współrzędne w adresie zaokrąglone do 2 miejsc (ok. 1 km). Odmowa albo błąd dają komunikat, nie pustą stronę.
- **Nazwy miejsc:**
  - zapisane miejsce trzyma `names: { pl?: string; en?: string }`;
  - przy dodaniu znamy nazwę w bieżącym języku, a brakującą karta dobiera z `GET /api/places/:id?lang=` przy pierwszym wyświetleniu w drugim języku.
- **Karta „Teraz” na Starcie:** pierwsze zapisane miejsce, inaczej ostatnio oglądane, inaczej zachęta do wyszukania.
- **Ikony pogody:** własne SVG dla grup kodów WMO (`clear`, `partly-cloudy`, `cloudy`, `fog`, `drizzle`, `rain`, `snow`, `showers`, `thunderstorm`, `unknown`; noc dla `clear` i `partly-cloudy`). Ikona ma `aria-hidden`, a opis jest tekstem obok albo w `aria-label` wiersza.
- **Fonty** Inter i Space Grotesk (jak w makietach, licencja OFL) z własnego serwera:
  - ze zgodą (Z2) przez `@fontsource-variable/inter` i `@fontsource-variable/space-grotesk`, tylko podzbiory `latin` i `latin-ext`;
  - bez zgody fonty systemowe.
- **Tokeny:**
  - kolory z makiet (`bg`, `surface`, `text`, `muted`, `border`, `track`, `accent`, `accent-soft`, `on-accent`, `warm`, `warm-soft`) jako zmienne CSS;
  - Tailwind 4 `@theme` w `main.css`, motyw ciemny przez klasę `dark` na `<html>`;
  - kontrast każdej pary tekst/tło sprawdzony testem (funkcja kontrastu WCAG, bez nowej zależności).
- **Testy:**
  - Vitest dla `app/utils`, `app/composables` i `app/stores`, z progiem 80% linii tylko dla tych katalogów;
  - komponenty testowane zachowaniem (`mountSuspended`), bez progu;
  - `axe-core` na zamontowanych komponentach: najpierw próba na happy-dom, a gdy nie zadziała, testy a11y w osobnym projekcie Vitest na jsdom (wymaga zgody na `jsdom`).
- **Wykres 16 dni:** lista wierszy z paskami zakresu min–maks w HTML (jak w makiecie), nie ECharts. ECharts tylko dla 48 godzin.
- **Strona błędu** `app/error.vue` dla nieznanych adresów (przez `200.html`), z linkiem do Startu, w języku z adresu.
- **`smoke.sh`:**
  - `check_home` sprawdza `/pl/` (strona z `/_nuxt/`);
  - nowe `check_root`: `/` z `Accept-Language: pl` daje 302 na `/pl/` albo 200 ze stroną przekierowania;
  - głęboki link to `/pl/place/nie-istnieje`;
  - `check_api_docs` wymaga także `"/api/places/{id}"`.

## Review Focus

1. **Miejsce w innej strefie czasowej niż przeglądarka** (Lizbona, Tokio, Nowy Jork oglądane z Polski): godziny i dni są lokalne dla miejsca, a „teraz” na wykresie stoi we właściwej godzinie. Testy:
   - zadanie 4: `local-time.spec.ts` z `TZ=America/New_York` w konfiguracji Vitest;
   - zadanie 8: znacznik „teraz” z `utcOffsetSeconds`.
2. **`null` w danych modelu** (brak temperatury, opadu, wschodu słońca w dniu polarnym): pokazujemy „—”, wykres ma przerwę, nigdzie nie ma `NaN`, `undefined` ani błędu. Testy:
   - zadanie 4: formatery;
   - zadanie 7: sekcja „Teraz” i lista dni z `null`;
   - zadanie 8: seria z `null`.
3. **Zepsuty albo stary `localStorage`** (ręczna edycja, inny kształt, pełny magazyn, Safari w trybie prywatnym rzucające wyjątkiem): wartości domyślne, aplikacja działa, nic nie leci do konsoli jako nieobsłużony błąd. Testy:
   - zadanie 4: `usePersistedRef`;
   - zadanie 9: magazyn miejsc z 25 wpisami albo z obiektem zamiast tablicy.
4. **Zły adres miejsca** (`/pl/place/abc`, `/pl/place/@999,0`, `/pl/place/0-x`, id nieistniejące w GeoNames): komunikat „Nie znaleziono miejsca” z linkiem do wyszukiwarki. Dla złego formatu nie ma zapytania do API. Testy:
   - zadanie 2: 404 `place_not_found` z API;
   - zadanie 7: `parsePlaceSlug` i strona z każdym z tych adresów.
5. **Szybkie pisanie przy wolnej sieci i limit API:**
   - starsza odpowiedź nie nadpisuje nowszej;
   - Enter bez wyników nic nie psuje;
   - 429 z `Retry-After` daje komunikat z czasem, nie pustą listę.

   Test: zadanie 6, `usePlaceSearch` na sztucznych zegarach i odpowiedziach w odwrotnej kolejności.

---

## Zadania dla Łukasza

- [x] **Z1. Akceptacja makiet etapu 2** (zadanie 1) przed kodem widoków. Zaakceptowane 2026-12-18.
- [x] **Z2. Zgoda na `@fontsource-variable/inter` i `@fontsource-variable/space-grotesk`** (zadanie 4). Bez niej zostają fonty systemowe. Zgoda z 2026-12-18.

### Zadanie 1: Makiety etapu 2

**Bez gałęzi** (zmiana w canvasie makiet). Zapis akceptacji trafia do planu w zadaniu 2.

**Ekrany** (nowe artboardy, pełne makiety zostają jako wersja docelowa):
- Start (etap 2) bez bloku klimatu, w trzech stanach: z miejscami, bez miejsc i z odmową geolokalizacji;
- Prognoza (etap 2) z wykresem 48 h, przyciskiem „Pokaż jako tabelę”, listą 16 dni i „Słońcem”;
- wyszukiwarka:
  - otwarta lista podpowiedzi;
  - stany: ładowanie, brak wyników, błąd i limit;
- stany strony miejsca: ładowanie (szkielety), dane nieświeże, „Nie znaleziono miejsca”, źródło niedostępne;
- Źródła danych;
- menu jednostek (popover) w obu motywach;
- telefon 390 px: Start i Prognoza.

- [x] **Krok 1:** artboardy w canvasie (`project/*.dc.html`), w obu motywach. Wynik: rząd „Etap 2” z 7 ekranami (`S2Start`, `S2Place`, `S2States`, `S2Components`, `S2Sources`, `S2PhoneStart`, `S2PhonePlace`); w nawigacji bez Klimatu i Mapy; w Prognozie przycisk „Pokaż jako tabelę” i karta „O danych” obok „Słońca”; na telefonie lista dni bez kolumny wiatru (wiatr w `aria-label` wiersza).
- [x] **Krok 2:** link do canvasu i lista zmian dla Łukasza. Czekam na akceptację (Z1); poprawki w kolejnych rundach. Wynik: zaakceptowane bez poprawek 2026-12-18.

### Zadanie 2: API pod front (porywy, miejsce po id)

**Gałąź:** `feat/api-place-lookup`.

**Pliki:**
- Modyfikacja w `packages/shared/src/`:
  - `forecast.ts`: `cloudCover` zastąpione przez `windGusts`;
  - `places.ts`: `placeIdParamsSchema` i `placeLookupQuerySchema`;
  - `errors.ts`: kod `place_not_found`;
  - testy obok.
- Modyfikacja w `apps/api/src/`:
  - `open-meteo/open-meteo.client.ts`: `CURRENT_FIELDS`, `GET_URL`, `getPlace`, `ESTIMATED_COST.place`;
  - `open-meteo/mappers.ts`: `mapPlace` dla płaskiej odpowiedzi `/v1/get`;
  - `forecast/forecast.service.ts`: klucz `current:v2`;
  - `places/places.service.ts`: `lookup`;
  - `places/places.controller.ts`: trasa `:id` po `search`;
  - `docs/openapi.ts`.
- Nowe fixtures: `open-meteo/__fixtures__/get-place.json` z prawdziwej odpowiedzi.
- Testy: specy obok plików, `test/places.e2e-spec.ts`.
- Modyfikacja deployu: `scripts/deploy/smoke.sh` i `smoke.test.mjs` (`"/api/places/{id}"` w `check_api_docs`).
- Dokumenty:
  - README, sekcja „API”;
  - `master-plan.md`: link do tego planu;
  - plan etapu 1: zadanie 11, krok 4 odhaczony z wynikiem;
  - ten plan: odhaczone zadanie 1 i wynik RSS z `/api/status` po ok. dobie (etap 0, Q5).

**Interfejsy (produkuje):**
- `forecastCurrentSchema`: pole `windGusts: number | null` (km/h) zamiast `cloudCover`.
- `placeIdParamsSchema` → `{ id: number }`: string z samych cyfr, od 1 do 2^31−1. `placeLookupQuerySchema` → `{ lang: Language }`, domyślnie `'en'`.
- `apiErrorCodeSchema` z nowym kodem `'place_not_found'` (zmiana tylko dodająca).
- `OpenMeteoClient.getPlace(id: number, lang: Language): Promise<Place>`. Odpowiedź 400 ze źródła daje `PlaceNotFoundError`. Szacowany koszt 1.
- `PlacesService.lookup(id: number, lang: Language): Promise<{ body: Place; cacheControl: string }>`:
  - klucz `place:v1:<lang>:<id>`, polityka jak wyszukiwanie (30 dni);
  - pobranie ze źródła zużywa jedno pobranie z limitu nowych miejsc;
  - braku nie cachujemy.
- `GET /api/places/:id?lang=pl|en`:
  - 200 `Place` z `public, max-age=86400`;
  - 404 `{ error: 'place_not_found' }` z `no-store`;
  - 400 dla złego id.

  OpenAPI: ścieżka `/api/places/{id}`.
- Klucz cache bieżących warunków `current:v2:<lat>:<lon>`. Stare wpisy `v1` wygasają same.

- [x] **Krok 1:** testy:
  - shared:
    - `placeIdParamsSchema`: `'0'`, `'-1'`, `'1.5'`, `'abc'`, `'2147483648'` dają błąd, a `'3094802'` daje `3094802`;
    - `forecastCurrentSchema` wymaga `windGusts`.
  - mapper: `get-place.json` daje `Place` z `admin1: 'Województwo małopolskie'`, `timezone: 'Europe/Warsaw'`.
  - klient:
    - URL zawiera `id=3094802&language=pl`;
    - 400 rzuca `PlaceNotFoundError`;
    - `CURRENT_FIELDS` ma 10 pozycji z `wind_gusts_10m` i bez `cloud_cover`.
  - e2e:
    - `/api/places/3094802?lang=pl` daje 200 i `Cache-Control: public, max-age=86400`;
    - drugie zapytanie nie woła źródła;
    - nieznane id daje 404 `place_not_found` i `no-store`;
    - `/api/places/abc` daje 400;
    - `/api/places/search?q=kra&lang=pl` dalej daje 200 (kolejność tras).
- [x] **Krok 2:** `pnpm --filter @weatherhub/shared test` i `pnpm --filter @weatherhub/api test` dają FAIL.
- [x] **Krok 3:** implementacja według interfejsów.
- [x] **Krok 4:** testy zielone. Do tego `ddev exec -s web 'pnpm --filter @weatherhub/api test:coverage:all'` (próg 80%). W DDEV `curl /api/places/3094802?lang=pl` i `/api/forecast?lat=50.06&lon=19.94` mają `windGusts`.
- [x] **Krok 5:**
  - pełny gate i grep zakazanych nazw;
  - Fable (medium);
  - commit `feat(api): add place lookup by id and wind gusts`;
  - push, PR (assignee), CI i DeepSeek, odpowiedzi;
  - merge, a po deployu `curl` produkcji na `/api/places/3094802?lang=pl`.
- Wynik (2026-12-18): PR #35 zmergowany, deploy zielony. Na produkcji `/api/places/3094802?lang=pl` 200 z `public, max-age=86400`, nieznane id 404, prognoza ma `windGusts`. Po review Fable: 404 tylko dla „Location ID not found”, 400 z ciałem uciętym przez limit czasu to `source_unavailable`, miejsce z innym id niż żądane to błąd źródła. Po review DeepSeeka: ta ostatnia kontrola liczy się w `upstream.errors`. Świadomie bez zmian: miejsce usunięte później z GeoNames jest odświeżane co minutę przez okno stale (rzadkie, ograniczone limitem).

### Zadanie 3: Języki i adresy

**Gałąź:** `feat/web-i18n`.

**Pliki:**
- Nowe:
  - `apps/web/i18n/locales/pl.json` i `en.json`;
  - `apps/web/public/index.html` (strona przekierowania);
  - `apps/web/app/utils/pick-locale.ts` ze spec;
  - `apps/web/test/locales.spec.ts`;
  - `apps/web/test/root-redirect.spec.ts`.
- Modyfikacja:
  - `apps/web/nuxt.config.ts` (moduł i18n, `htmlAttrs` z `useLocaleHead`);
  - `apps/web/app/app.vue`;
  - `apps/web/app/pages/index.vue` (teksty z i18n);
  - `apps/web/package.json`;
  - `scripts/deploy/htaccess`;
  - `scripts/deploy/smoke.sh` i `smoke.test.mjs`.

**Interfejsy (produkuje):**
- konfiguracja i18n:
  - `locales`: `pl` (`language: 'pl-PL'`) i `en` (`language: 'en-GB'`), z plikami `pl.json` i `en.json`;
  - `strategy: 'prefix'`, `defaultLocale: 'en'`, `lazy: true`;
  - `detectBrowserLanguage: { useCookie: true, cookieKey: 'i18n_redirected', redirectOn: 'root', fallbackLocale: 'en' }`.
- `pickLocale(cookie: string, languages: readonly string[]): 'pl' | 'en'`:
  - wartość `i18n_redirected` z ciasteczka wygrywa;
  - potem pierwszy język z listy zaczynający się od `pl`;
  - inaczej `'en'`.

  Ta sama logika (kopia z komentarzem i testem zgodności) siedzi w skrypcie `public/index.html`.
- `public/index.html`:
  - `<title>WeatherHub</title>`;
  - skrypt z `location.replace('/pl/' | '/en/')`;
  - `<noscript>` z linkami do obu wersji;
  - bez `/_nuxt/`.
- `.htaccess`, przed regułą `200.html`:
  - `RewriteRule ^$ /<lang>/ [R=302,L]`: najpierw według ciasteczka `i18n_redirected=(pl|en)`, potem według `Accept-Language` zaczynającego się od `pl`, inaczej `/en/`;
  - `Vary: Accept-Language, Cookie` na odpowiedzi dla `/`.
- Klucze i18n zaczynają się od nazwy obszaru: `nav.*`, `home.*`, `place.*`, `search.*`, `units.*`, `theme.*`, `errors.*`, `weather.*`, `sources.*`, `footer.*`.

- [x] **Krok 1:** testy:
  - `pickLocale('i18n_redirected=en', ['pl-PL'])` daje `'en'`;
  - `pickLocale('', ['pl-PL', 'en'])` daje `'pl'`;
  - `pickLocale('', ['en-US', 'pl'])` daje `'en'`;
  - `pickLocale('i18n_redirected=de', ['pl'])` daje `'pl'`;
  - `root-redirect.spec.ts`: skrypt z `public/index.html` uruchomiony z atrapą `document.cookie`, `navigator.languages` i `location.replace` daje te same wyniki;
  - `locales.spec.ts`: zbiory kluczy `pl.json` i `en.json` równe, żadna wartość pusta;
  - `smoke.test.mjs`: `check_root` przyjmuje 302 na `/pl/` i 200 ze stroną przekierowania, a odrzuca 500.
- [x] **Krok 2:** testy dają FAIL.
- [x] **Krok 3:** instalacja `@nuxtjs/i18n` (zgoda Q13), konfiguracja, pliki tłumaczeń, strona przekierowania, `.htaccess`, `smoke.sh`.
- [x] **Krok 4:** sprawdzenia:
  - `pnpm --filter @weatherhub/web build`;
  - w `dist/` są `index.html` (nasza strona przekierowania, nie nadpisana), `pl/index.html`, `en/index.html` i `200.html`;
  - `<html lang>` w `pl/index.html` to `pl-PL`;
  - w `nuxt dev` `/` przechodzi na język przeglądarki.
- [x] **Krok 5:**
  - gate, Fable (medium), commit `feat(web): add pl and en routes with a root language redirect`, PR, CI i DeepSeek, merge;
  - na produkcji `curl -H 'Accept-Language: pl'`, `-H 'Accept-Language: en'` i z ciasteczkiem na `/`;
  - wynik zapisany tu: czy LiteSpeed obsługuje regułę i czy LSCache nie psuje `Vary`;
  - jeśli reguła nie działa, osobny PR ją usuwa, a zostaje sama strona przekierowania.
- Wynik kroków 1–4 (2026-12-18):
  - `nuxt generate` zostawia nasze `index.html` (ostrzeżenie NUXT_B4015 jest spodziewane: przy strategii `prefix` nie ma strony `/`); `pl/index.html` ma `lang="pl-PL"`, `en/index.html` `en-GB`, `200.html` `en`.
  - Opcji `lazy` w 10.8 nie ma: pliki z `file` ładują się osobno same. W statycznym buildzie klient pobiera `/_i18n/<hash>/<język>/messages.json`, które `generate` zapisuje jako pliki; `.htaccess` wyłącza `/_i18n/` z fallbacku `200.html`, tak jak `/_nuxt/`.
  - Reguła `.htaccess` sprawdzona na Apache 2.4 w jednorazowym kontenerze: bez nagłówków `/en/`, `Accept-Language: pl-PL,…` i `PL` dają `/pl/`, `en-US,pl` i `plx` dają `/en/`, ciasteczko `en` wygrywa z polskim językiem, `de` jest pomijane; `Vary: Accept-Language,Cookie` tylko na tej odpowiedzi.
  - W `nuxt dev` `/` serwuje stronę przekierowania, `/pl/` i `/en/` mają właściwy `lang` i tekst.
  - Smoke: `check_root` (302 na `/pl/` lub `/en/` z `Vary`, albo 200 ze stroną przekierowania), `check_home` na `/pl/`, `check_deep_link` na `/pl/place/nie-istnieje`.
  - Ostrzeżenie „I18n baseUrl is required” zostaje do zadania z SEO: domeny produkcji nie wpisujemy do repo.
- Wynik kroku 5 (2026-12-18): PR #36 zmergowany, deploy i smoke zielone. LiteSpeed obsługuje regułę: `/` bez nagłówków daje 302 na `/en/`, `Accept-Language: pl-PL,…` na `/pl/`, ciasteczko `en` wygrywa z polskim językiem; `Vary: Accept-Language, Cookie` i `Cache-Control: no-store` tylko na tej odpowiedzi (flaga `E=` i `Header … env=` działają). LiteSpeed dodaje sam `Vary: User-Agent` do pozostałych odpowiedzi, co niczego nie psuje. `/pl/` ma `lang="pl-PL"` i polski tekst, pliki `/_i18n/<hash>/<język>/messages.json` dają 200 z JSON-em, brakujący 404. Reguła zostaje. Uwaga DeepSeeka o `set -e` w `check_root` nie trafiła (sprawdzenia biegną w warunku `if`), bez zmian.

### Zadanie 4: Design system, layout, ustawienia

**Gałąź:** `feat/web-design-system`.

**Pliki:**
- Nowe w `apps/web/app/`:
  - `assets/css/tokens.css`;
  - `utils/` z testami obok: `units.ts`, `local-time.ts`, `contrast.ts`, `theme-script.ts`;
  - `composables/usePersistedRef.ts` ze spec;
  - `stores/settings.ts` ze spec;
  - `components/ui/`: `UiButton.vue`, `UiIconButton.vue`, `UiCard.vue`, `UiBadge.vue`, `UiAlert.vue`, `UiSkeleton.vue`;
  - `components/layout/`: `AppHeader.vue`, `AppNav.vue`, `AppFooter.vue`, `SkipLink.vue`, `LanguageSwitch.vue`, `UnitsMenu.vue`, `ThemeToggle.vue`;
  - `layouts/default.vue`, `error.vue`.
- Testy komponentów: `apps/web/test/components/*.spec.ts`, pomocnik `apps/web/test/axe.ts`.
- Modyfikacja: `assets/css/main.css` (`@theme`, wariant `dark`), `nuxt.config.ts` (Pinia, `reka-ui/nuxt`, skrypt motywu w `head`, preload fontu), `vitest.config.ts` (próg 80% linii dla `app/utils`, `app/composables`, `app/stores`; `TZ=America/New_York`), `package.json`.
- Usunięcie: `components/HealthBadge.vue` (strona startowa dostaje układ z makiety, a stan API pokazuje `/api/status`).

**Interfejsy (produkuje):**
- Jednostki (`utils/units.ts`):
  - `type TemperatureUnit = 'c' | 'f'`, `type WindUnit = 'kmh' | 'ms' | 'mph'`;
  - `formatTemperature(celsius: number | null, unit: TemperatureUnit, locale: string): string`, np. `'6,8 °C'`, a `null` daje `'—'`;
  - `formatWind(kmh: number | null, unit: WindUnit, locale: string): string`;
  - `formatPrecipitation(mm: number | null, locale: string): string`;
  - `formatPercent`, `formatPressure` analogicznie;
  - `compassPoint(degrees: number | null): 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW' | null`.
- Czas lokalny (`utils/local-time.ts`):
  - `formatLocalTime(local: string, locale: string): string` (`'15:00'`);
  - `formatLocalDay(local: string, locale: string, style: 'short' | 'long'): string` (`'śr 16'`, `'środa, 16 grudnia'`);
  - `dayLength(sunrise: string | null, sunset: string | null): { hours: number; minutes: number } | null`;
  - `placeNow(utcOffsetSeconds: number, now?: Date): string`: lokalny czas miejsca w formacie API, do znacznika „teraz”.
- `contrastRatio(foreground: string, background: string): number` (WCAG 2.x, kolory hex).
- `THEME_SCRIPT: string`: ustawia klasę `dark` na `<html>` na podstawie `weatherhub:settings:v1` i `prefers-color-scheme`; nieczytelny magazyn albo zły JSON liczą się jak brak zapisanego motywu (idzie za systemem, jak store). Zmiana po review Fable 2026-12-18; wcześniej: „przy wyjątku nic nie zmienia”.
- `usePersistedRef<T>(key: string, fallback: T, isValid: (value: unknown) => value is T): Ref<T>`:
  - czyta tylko w przeglądarce, a zły kształt albo wyjątek daje `fallback`;
  - zapisuje przy zmianie, a wyjątek zapisu połyka;
  - słucha zdarzenia `storage`, więc karty przeglądarki są zsynchronizowane.
- `useSettingsStore()` (Pinia, setup store):
  - stan `temperatureUnit: TemperatureUnit` (domyślnie `'c'`), `windUnit: WindUnit` (domyślnie `'kmh'`), `theme: 'light' | 'dark' | 'system'` (domyślnie `'system'`);
  - getter `isDark`, akcja `toggleTheme()`;
  - zapis w `weatherhub:settings:v1`.
- Komponenty `Ui*`:
  - propsy typowane;
  - `UiIconButton` wymaga `label` (trafia do `aria-label`);
  - `UiAlert` ma `tone: 'info' | 'warning' | 'error'` i `role="status"` albo `role="alert"` dla `error`;
  - `UiCard` ma slot `title`, a `headingLevel` domyślnie 2.
- Layout:
  - nagłówek jak w makiecie (logo, nawigacja, język, jednostki, motyw) bez „Zaloguj”;
  - `UnitsMenu` to Popover z Reka UI z dwiema grupami `RadioGroup`;
  - stopka z podpisem źródeł (pełna treść w zadaniu 10).
- `test/axe.ts`: `expectNoAxeViolations(element: Element): Promise<void>`, bez reguły `color-contrast`, bo kontrast pilnuje `contrast.spec.ts`.

- [x] **Krok 1:** testy:
  - `formatTemperature(6.8, 'c', 'pl')` daje `'6,8 °C'`;
  - `formatTemperature(0, 'f', 'en')` daje `'32 °F'`;
  - `formatTemperature(null, 'c', 'pl')` daje `'—'`;
  - `formatWind(36, 'ms', 'pl')` daje `'10 m/s'`;
  - `compassPoint(350)` daje `'N'`, `compassPoint(null)` daje `null`;
  - przy `TZ=America/New_York`: `formatLocalTime('2026-12-17T03:00', 'pl')` daje `'03:00'`, a `formatLocalDay('2026-12-16', 'pl', 'short')` daje `'śr 16'`;
  - `dayLength('2026-12-15T07:28', '2026-12-15T15:41')` daje `{ hours: 8, minutes: 13 }`;
  - `placeNow(3600, new Date('2026-12-17T14:30:00Z'))` daje `'2026-12-17T15:30'`;
  - każda para tekst/tło z `tokens.css` (`text` i `muted` na `bg` i `surface`, `accent` na `surface`, `on-accent` na `accent`, `warm` na `warm-soft`) ma kontrast ≥ 4,5 w obu motywach;
  - `usePersistedRef`:
    - JSON z innym kształtem daje `fallback`;
    - `getItem` rzucający wyjątkiem daje `fallback`;
    - `setItem` rzucający `QuotaExceededError` nie przerywa;
    - zdarzenie `storage` aktualizuje wartość;
  - `THEME_SCRIPT`: z `theme: 'dark'` w magazynie daje klasę `dark`, z uszkodzonym JSON-em nic nie zmienia;
  - `AppHeader`:
    - klawiatura otwiera `UnitsMenu`, wybór `°F` zmienia store, `Escape` zamyka menu i fokus wraca na przycisk;
    - `LanguageSwitch` prowadzi do tej samej strony w drugim języku;
    - axe bez naruszeń;
  - `error.vue` z nieznanym adresem pokazuje link do Startu.
- [x] **Krok 2:** testy dają FAIL.
- [x] **Krok 3:**
  - instalacja `pinia`, `@pinia/nuxt`, `reka-ui` i `axe-core` (zgoda Q13);
  - fonty po zgodzie Z2;
  - próba `axe-core` na happy-dom; wynik zapisany tutaj. Gdy nie działa, pytam o `jsdom`.
- [x] **Krok 4:**
  - testy zielone, pokrycie ≥ 80% w trzech katalogach;
  - w przeglądarce (DDEV) oba motywy bez mignięcia przy przeładowaniu;
  - nawigacja samą klawiaturą;
  - widok 390 px.
- [x] **Krok 5:** gate, Fable (medium), commit `feat(web): add design tokens, layout, settings and theme`, PR, CI i DeepSeek, merge, sprawdzenie produkcji. Zrobione: PR #37.
- Wynik kroków 1–4 (2026-12-18):
  - `axe-core` 4.14 działa na happy-dom (bez reguły `color-contrast`, której happy-dom nie policzy), więc `jsdom` niepotrzebny.
  - happy-dom nie symuluje aktywacji przycisku klawiszem: test sprawdza, że wyzwalacz `UnitsMenu` to natywny `<button>` w kolejności tabulacji, otwiera go kliknięciem, a wybór °F robi strzałką (roving focus Reka UI) i zamyka `Escape`, po czym fokus wraca na przycisk.
  - Liczby z jednostką łączy twarda spacja (`6,8\u00a0°C`), żeby się nie łamały. Funkcje dat dostają tag języka strony (`pl-PL`, `en-GB`): samo `en` daje format amerykański.
  - `usePersistedRef` czyta `localStorage` dopiero po hydratacji (`app:suspense:resolve`), żeby prerenderowany HTML i pierwszy render klienta się zgadzały; motyw przed pierwszym malowaniem ustawia `THEME_SCRIPT` (w `<head>` przed arkuszem CSS), a potem klasę `dark` prowadzi wtyczka `theme.client.ts`.
  - Przełącznik motywu ma stałą etykietę „Tryb ciemny” z `aria-pressed` (zmiana etykiety razem ze stanem myli czytniki).
  - Komponenty bez prefiksu katalogu (`pathPrefix: false`). Limit czasu testów `web` 15 s: axe na całym layoucie pod pokryciem trwa kilka sekund.
  - Fonty z `@fontsource-variable` w `_nuxt/`, tylko latin i latin-ext: własne reguły `@font-face` w `assets/css/fonts.css`, bo CSS paczek deklaruje wszystkie podzbiory (cyrylica, greka, wietnamski; uwaga DeepSeeka). Preload tylko Inter latin i latin-ext.
  - Zrzuty statycznego buildu w headless Chromium: oba motywy i 390 px zgodne z makietą. W nawigacji na razie tylko Start: Prognoza i Źródła danych dochodzą z zadaniami 9 i 10, a link do GitHuba czeka, aż repo będzie publiczne.
  - Pokrycie: `app/utils`, `app/composables`, `app/stores` 100% linii.
  - Po review Fable (2026-12-18):
    - `THEME_SCRIPT` przy nieczytelnym magazynie albo złym JSON-ie idzie za motywem systemu (jak store), zamiast niczego nie zmieniać, co zmienia interfejs z planu;
    - preferencja systemu też jest czytana po hydratacji, a wtyczka motywu ustawia klasę raz po hydratacji, potem śledzi zmiany;
    - `lang` i preload fontu w `useAppHead()`, używanym też przez `error.vue`;
    - link języka na stronie błędu prowadzi na Start drugiej wersji;
    - nazwy dostępne zawierają widoczny tekst (WCAG 2.5.3);
    - linki nawigacji i logo mają 44 px (po review DeepSeeka korzeń zostaje przy 16 px, a tekst ciała 15 px, bo przy `html { font-size: 15px }` `min-h-11` dawało 41,25 px);
    - ciśnienie bez grupowania cyfr, a „-0” jest usuwane bez `signDisplay`, które rzuca w starszych przeglądarkach.
    - `THEME_SCRIPT` bierze zapisany motyw tylko z obiektu, który store uznaje za poprawny (te same listy jednostek), żeby po hydratacji motyw nie przeskakiwał (uwaga DeepSeeka).
    - Uwaga o długości dnia przy zmianie czasu odrzucona: zmiana jest w nocy, przed wschodem; ujemna długość (dzień polarny) daje `null`.

### Zadanie 5: Storybook dla design systemu

**Gałąź:** `feat/web-storybook`.

**Pliki:**
- Nowe:
  - `apps/web/.storybook/main.ts`;
  - `apps/web/.storybook/preview.ts` (tokeny, przełącznik motywu, i18n);
  - `apps/web/app/components/ui/*.stories.ts`.
- Modyfikacja:
  - `apps/web/package.json`: `storybook`, `storybook:build` do `storybook-static/`;
  - `.github/workflows/ci.yml`: krok `pnpm --filter @weatherhub/web storybook:build` w jobie `build`;
  - `.gitignore`;
  - `.prettierignore`.

**Interfejsy (produkuje):** historie dla każdego `Ui*` we wszystkich wariantach i w obu motywach. Build Storybooka nie trafia do paczki wydania (`pack.sh` bez zmian).

- [x] **Krok 1:** krótka próba `@nuxtjs/storybook` 11 z Tailwind 4 i TS 6. Gdy nie działa, `@storybook/vue3-vite` 11 z atrapami `NuxtLink` i `useI18n` (ta sama zgoda Q13). Wynik zapisany tutaj.
- [x] **Krok 2:** historie, a potem `storybook:build` kończy się kodem 0 lokalnie.
- [x] **Krok 3:** gate (z `type-check` obejmującym `*.stories.ts`), Fable (medium), commit `chore(web): add storybook for the design system`, PR, CI z nowym krokiem, DeepSeek, merge. Zrobione: PR #38.
- Wynik kroków 1–2 (2026-12-18):
  - `@nuxtjs/storybook` 11.0.1 ze `storybook` 11.0.7 działa z Nuxt 4.7, Vite 8, Tailwind 4 i TS 6. Framework w `.storybook/main.ts` to `@nuxtjs/storybook` (jego preset), więc historie mają CSS, wtyczki (i18n, Pinia) i auto-importy aplikacji. Modułu nie ma w `modules` w `nuxt.config.ts`: Storybook działa osobno (`pnpm --filter @weatherhub/web storybook`, port 6006), a nie pod `/_storybook` w `nuxt dev`.
  - Typy `Meta`, `StoryObj`, `Preview` i `Decorator` są w `@storybook/vue3-vite` 11.0.7, dodanym jako bezpośrednia zależność deweloperska (ta sama zgoda Q13). Ta sama wersja była już w drzewie jako zależność pośrednia; pnpm nie pozwala importować jej z `apps/web`.
  - Przełącznik motywu w pasku Storybooka ustawia `theme` w store ustawień, a nie klasę `dark`: wtyczka motywu cofałaby klasę ustawioną bezpośrednio.
  - `nuxt typecheck` obejmuje `*.stories.ts` (są w `app/`) i `.storybook/` (`typescript.tsConfig` / `nodeTsConfig` w `nuxt.config.ts`).
  - Nuxt nie rejestruje `*.stories.ts` jako komponentów, a `nuxt generate` ich nie zawiera. `storybook-static/` jest w `.gitignore` i `.prettierignore`, a `pack.sh` zostaje bez zmian.
  - Ostrzeżenia buildu (`IMPORT_IS_UNDEFINED` w atrapie `router.js`, rozmiar paczki ponad 500 kB) pochodzą z modułu i rozmiaru całego Storybooka, nie z historii.
  - Zrzuty w headless Chromium potwierdzają tokeny, fonty i oba motywy.

### Zadanie 6: Wyszukiwarka i „Moja lokalizacja”

**Gałąź:** `feat/web-search`.

**Pliki:**
- Nowe w `apps/web/app/`:
  - `utils/` z testami obok: `api.ts`, `place-slug.ts`;
  - `composables/` z testami obok: `usePlaceSearch.ts`, `useGeolocation.ts`;
  - `components/search/`: `PlaceSearch.vue`, `MyLocationButton.vue`.
- Testy komponentów: `apps/web/test/components/PlaceSearch.spec.ts`.
- Modyfikacja: `pages/index.vue`.

**Interfejsy (produkuje):**
- `apiGet<T>(path: string, query: Record<string, string | number>, signal?: AbortSignal): Promise<T>`:
  - opakowuje `$fetch` z limitem czasu 10 s;
  - rzuca `ApiFailure`.
- `class ApiFailure extends Error`:
  - `kind: 'rate_limited' | 'unavailable' | 'not_found' | 'invalid' | 'network' | 'unknown'`;
  - `retryAfterSeconds: number | null`.
- `placeSlug(place: { id: number; name: string }): string`:
  - `'3094802-krakow'`: litery łacińskie bez znaków diakrytycznych (także `ł` na `l`), małe, myślniki;
  - pusta nazwa daje samo id.
- `coordsSlug(lat: number, lon: number): string` daje `'@50.06,19.94'`.
- `parsePlaceSlug(slug: string)` zwraca `{ kind: 'id'; id: number } | { kind: 'coords'; lat: number; lon: number } | null`:
  - id ma zakres jak w API;
  - współrzędne w zakresie, z najwyżej 4 miejscami;
  - reszta daje `null`.
- `usePlaceSearch(query: Ref<string>, locale: Ref<'pl' | 'en'>)` zwraca `{ results: Ref<Place[]>; status: Ref<'idle' | 'loading' | 'done' | 'error'>; failure: Ref<ApiFailure | null> }`:
  - czeka 300 ms;
  - poniżej 2 znaków po `trim` stan `idle` bez zapytania;
  - nowe zapytanie przerywa poprzednie.
- `useGeolocation()` zwraca `{ locate(): Promise<{ lat: number; lon: number }>; status; error: Ref<'denied' | 'unavailable' | 'timeout' | 'unsupported' | null> }`.
- `PlaceSearch`:
  - Combobox z Reka UI, w wierszu nazwa, `admin1` i kraj;
  - Enter albo kliknięcie prowadzi do `/<locale>/place/<placeSlug>`;
  - region `aria-live` z liczbą wyników albo komunikatem błędu.
- `MyLocationButton` prowadzi do `/<locale>/place/<coordsSlug>` i pokazuje błąd przez `UiAlert`.

- [x] **Krok 1:** testy:
  - `parsePlaceSlug('3094802-krakow')` daje id `3094802`;
  - `parsePlaceSlug('@50.06,19.94')` daje współrzędne;
  - `parsePlaceSlug('abc')`, `'@999,0'`, `'0-x'`, `'@50.06'` dają `null`;
  - `placeSlug({ id: 1, name: 'Łódź' })` daje `'1-lodz'`;
  - `usePlaceSearch` na sztucznych zegarach:
    - `'kr'`, `'kra'` i `'krak'` w odstępach 100 ms dają jedno zapytanie;
    - odpowiedź dla `'kra'`, która przyszła po `'krak'`, nie zmienia wyników;
    - 429 z `Retry-After: 30` daje `failure.kind === 'rate_limited'` i `retryAfterSeconds === 30`;
  - `apiGet` z odpowiedzią 503 `budget_exhausted` daje `kind: 'unavailable'`;
  - `useGeolocation` z odmową daje `error === 'denied'`;
  - `PlaceSearch`: strzałka w dół i Enter prowadzą do adresu miejsca, `Escape` zamyka listę, axe bez naruszeń.
- [x] **Krok 2:** testy dają FAIL.
- [x] **Krok 3:** implementacja.
- [x] **Krok 4:** testy zielone. W DDEV z prawdziwym API: polskie znaki, brak wyników, czytnik ekranu (NVDA albo Orca, jeśli dostępny; inaczej zaznaczam, że nie sprawdzone).
- [x] **Krok 5:** gate, Fable (medium), commit `feat(web): add place search and my location`, PR, CI i DeepSeek, merge. Zrobione: PR #39 (DeepSeek: pierwszy przebieg z odpowiedziami w PR; drugi nie ruszył, HTTP 402, brak środków na koncie DeepSeek).
- Wynik kroków 1–4 (2026-12-18):
  - Adres miejsca składa `placePath(locale, slug)` (`utils/place-path.ts`), a nie `localePath()`: ten dodaje prefiks języka tylko do tras, które zna, a strony miejsca jeszcze nie ma (zadanie 7).
  - `apiGet` ściga `$fetch` z przerwaniem i limitem 10 s (`Promise.race`), więc kończy się także wtedy, gdy `fetch` zignoruje sygnał. `AbortSignal.any` jest za nowe dla przeglądarek, pod które budujemy. `retry: 0`, bo `ofetch` domyślnie powtarza GET przy 429 i 5xx, a każde powtórzenie może kosztować zapytanie do źródła. Mapowanie: 429 → `rate_limited`; 502, 503, 504 → `unavailable`; 404 → `not_found`; 400 → `invalid`; brak odpowiedzi albo limit czasu → `network`; reszta → `unknown`. `Retry-After` jako sekundy albo data HTTP.
  - `usePlaceSearch` wysyła zapytanie dopiero przy kilku literach lub cyfrach (od decyzji niżej: 3), więc same znaki interpunkcyjne nie dają 400. Nie importuje nic z `@weatherhub/shared` poza typami: Zod nie trafia do paczki klienta.
  - `useGeolocation` ma poza limitem przeglądarki (10 s, nie liczy czasu na decyzję o zgodzie) własny limit 60 s: niektóre przeglądarki nie odpowiadają wcale po zamknięciu okna zgody.
  - Escape zamyka listę i zostawia tekst. Pole `type="search"` czyściłoby się samo, więc obsługa na elemencie wokół pola blokuje akcję domyślną i sama zamyka listę (`ComboboxInput` nie przekazuje dalej własnego `@keydown`).
  - Liczba wyników idzie przez `Intl.PluralRules` (polskie formy one, few, many, other), a nie przez pluralizację vue-i18n.
  - Jeden region `role="status"` pod polem: „Szukamy…”, liczba wyników, brak wyników albo błąd (limit z liczbą sekund). Lista ma wysokość do 24 rem albo do dostępnego miejsca i przewija się.
  - Test `axe` dla komponentu bez layoutu wyłącza tylko regułę `region` (opcja `isolated` w `test/axe.ts`).
  - Sprawdzone w DDEV z prawdziwym API w headless Chromium, sterowanym przez DevTools Protocol:
    - „łódź” daje 10 wyników z województwem i krajem;
    - strzałka i Enter prowadzą do `/pl/place/<id>-krakow`;
    - Escape zamyka listę z zachowaniem tekstu;
    - „xyzzzq” daje komunikat o braku wyników;
    - widok 390 px zgodny z makietą.
  - Czytnik ekranu (NVDA, Orca): nie sprawdzony, bo w WSL go nie ma. Role i nazwy sprawdzają testy i axe.
  - Strona miejsca powstaje w zadaniu 7. Do tego czasu link z wyszukiwarki pokazuje stronę błędu 404.
  - Po review Fable (2026-12-18):
    - pole ma `maxlength="100"`, a `usePlaceSearch` stosuje te same zasady co schemat API: do 100 znaków, bez znaków sterujących (minimum liter: niżej);
    - czas po 429 jest w sekundach do 90 s, potem w minutach, a od 90 minut w godzinach (limit godzinowy dawał „3540 s”);
    - odpowiedź bez listy `results`, np. strona HTML, daje błąd `unknown` zamiast wyjątku;
    - każda zmiana tekstu zamyka starą listę, więc Enter nie otworzy miejsca dla wcześniejszego tekstu;
    - „Moja lokalizacja” nie przenosi na stronę miejsca, gdy użytkownik zdążył opuścić Start;
    - komunikat geolokalizacji to `UiAlert` z nowym `urgent` (`role="alert"`): region `status` wstawiony od razu z tekstem czytniki często pomijają;
    - region stanu wyszukiwarki nie dostaje `display: none`, gdy jest pusty.
    - Zostaje bez zmian:
      - lista zasłania region stanu: liczbę wyników widać na samej liście;
      - limit 60 s na zgodę: zgoda po minucie daje komunikat „Spróbuj ponownie”.
  - Po decyzji Łukasza (2026-12-18), w tym samym PR:
    - wyszukiwanie ma w API własny limit `SearchQuota`: 60 nowych wyszukiwań na minutę, 300 na godzinę, 600 na dobę na klienta. Wcześniej dzieliło limit nowych miejsc (10 na minutę, 100 na godzinę, 300 na dobę) z prognozą i stroną miejsca, a przy wolnym pisaniu dwa, trzy wyszukiwania mogły dać 429. Minutę i tak ogranicza ogólny limit 60 zapytań na adres. Godzina i doba to moja propozycja: doba to 12% dziennego budżetu (5000);
    - wyszukiwarka wysyła zapytanie dopiero od 3 liter lub cyfr (`MIN_LETTERS`), API dalej przyjmuje 2;
    - `usePlaceSearch` ma stan `loading` od pierwszego klawisza, a lista otwiera się tylko przy `done`: strzałka w dół nie pokaże wyników dla starszego tekstu (druga uwaga Fable).

### Zadanie 7: Strona miejsca (bez wykresu)

**Gałąź:** `feat/web-place-page`.

**Pliki:**
- Nowe w `apps/web/app/`:
  - `pages/place/[slug].vue`;
  - `utils/` z testami obok: `weather-code.ts`;
  - `composables/` z testami obok: `usePlaceForecast.ts`;
  - `components/place/`: `PlaceHeader.vue`, `CurrentConditions.vue`, `DailyForecast.vue`, `SunCard.vue`, `StaleNotice.vue`, `PlaceNotFound.vue`, `SavePlaceButton.vue`;
  - `components/weather/WeatherIcon.vue`.
- Testy komponentów: `apps/web/test/components/place/*.spec.ts`.

**Interfejsy:**
- Używa z zadań 4 i 6: formatery, `parsePlaceSlug`, `apiGet`, `ApiFailure`, `useSettingsStore`.
- Produkuje `weatherKind(code: number | null, isDay?: boolean | null): WeatherKind`, gdzie `WeatherKind` to `'clear' | 'clear-night' | 'partly-cloudy' | 'partly-cloudy-night' | 'cloudy' | 'fog' | 'drizzle' | 'rain' | 'snow' | 'showers' | 'thunderstorm' | 'unknown'`. Opis to klucz `weather.<kind>`.
- Produkuje `usePlaceForecast(slug: Ref<string>, locale: Ref<'pl' | 'en'>)`, który zwraca `{ place: Ref<PlaceView | null>; forecast: Ref<ForecastResponse | null>; status: Ref<'loading' | 'ready' | 'not_found' | 'error'>; failure: Ref<ApiFailure | null>; retry(): void }`:
  - `PlaceView` to `{ id: number | null; name: string; admin1: string | null; country: string | null; latitude: number; longitude: number }`;
  - dla współrzędnych `id: null`, a nazwa pochodzi z klucza `place.myLocation`;
  - zły slug daje `not_found` bez zapytania;
  - 404 z API daje `not_found`;
  - po wczytaniu zapisuje ostatnio oglądane miejsce w `weatherhub:last-place:v1`, czyli `{ slug: string; name: string }`.
- Produkuje `SavePlaceButton`: emituje `toggle`, a stan zapisania dostaje w propsie (zapis w magazynie miejsc w zadaniu 9; do tego czasu przycisk ukryty flagą `canSave`).
- Tytuł strony `<nazwa> · WeatherHub`, a `<h1>` to nazwa miejsca.

- [x] **Krok 1:** testy:
  - `weatherKind`:
    - `0` z `isDay: false` daje `'clear-night'`;
    - `61` daje `'rain'`, `95` daje `'thunderstorm'`;
    - `null` i `150` dają `'unknown'`;
  - `usePlaceForecast`:
    - slug `abc` daje `not_found` i zero wywołań `apiGet`;
    - 404 daje `not_found`;
    - 503 daje `error` z `kind: 'unavailable'`, a `retry()` pyta ponownie;
  - `CurrentConditions` z `temperature: null` i `windDirection: null`: brak `NaN` i `undefined` w tekście;
  - `DailyForecast`:
    - 16 wierszy, pasek min–maks na wspólnej skali;
    - dzień z `temperatureMin: null` bez paska;
    - `°F` zmienia wartości;
  - `SunCard` z `sunrise: null` daje „—”;
  - `StaleNotice` widoczne tylko przy `meta.stale`;
  - axe bez naruszeń dla całej strony w stanie `ready` i `not_found`.
- [x] **Krok 2:** testy dają FAIL. Uwaga: testy i kod powstawały razem, więc osobnego przebiegu z FAIL nie było.
- [x] **Krok 3:** implementacja według makiety „Prognoza (etap 2)”.
  - Odstępstwa od makiety: godzina pobrania danych („dane z 15:05”) jest w karcie „Teraz”, nie w nagłówku (w nagłówku dopisywana po wczytaniu przesuwała układ); „Opad” bez „(1 h)”, bo Open-Meteo liczy bieżące warunki w krokach 15-minutowych i okresu sumy nie podajemy, dopóki nie jest potwierdzony; kierunek wiatru słowami („z zachodu”), bo litera „W” po polsku myli się ze wschodem; wiatr na telefonie zajmuje cały wiersz.
  - Pasek dnia niebieski, gdy pokazane maksimum to najwyżej punkt zamarzania (0 °C albo 32 °F, po zaokrągleniu w wybranej jednostce), w pozostałe dni pomarańczowy.
  - Karta „O danych” bez linku „Źródła danych” (strona w zadaniu 10).
  - Klucze `wait.*` przeniesione z `search.wait` do wspólnego obszaru, `retryWaitText` używane przez wyszukiwarkę i stronę miejsca.
  - Ładowanie startuje po hydratacji, więc strona prerenderowana (np. z linków przykładowych w zadaniu 9) zgadza się z HTML-em z serwera.
  - Po review Fable: nagłówek bez szkieletów, gdy nazwa się nie wczytała; jeden region `role="status"` dla wszystkich stanów (ogłasza też „Nie znaleziono miejsca”); nowy adres czyści starą nazwę; odpowiedź bez poprawnego `utcOffsetSeconds` to błąd; kod WMO 1–2 to „Częściowo pochmurno”.
  - Do zadania 9: `weatherhub:last-place:v1` trzyma nazwę w języku z chwili zapisu (dla współrzędnych „Moja lokalizacja”); link „Prognoza” powinien to uwzględnić. Świadomie zostaje: „Dziś” liczone przy wczytaniu, więc karta otwarta po północy miejsca pokazuje wczorajszy dzień do odświeżenia.
- [x] **Krok 4:** testy zielone. W DDEV: Kraków, Lizbona, Tokio (inna strefa), `@50.06,19.94` i nieistniejące id. Szkielety bez przesunięć układu. Wynik: wszystkie pięć adresów działa; Tokio pokazuje czas miejsca (02:05). CLS mierzony w Chromium: 0,003–0,017 na komputerze i telefonie (próg „dobry” to 0,1); wyjątek to komunikat o nieświeżych danych, który wsuwa się nad treść (0,05).
- [x] **Krok 5:** gate, Fable (medium), commit `feat(web): add the place page with current and 16-day forecast`, PR, CI i DeepSeek, merge, sprawdzenie głębokiego linku na produkcji. Zrobione: PR #40 (DeepSeek: request changes, poprawki i odpowiedzi w PR, potem approve); produkcja sprawdzona w Chromium.

### Zadanie 8: Wykres 48 godzin

**Gałąź:** `feat/web-hourly-chart`.

**Pliki:**
- Nowe w `apps/web/app/`:
  - `components/place/HourlyChart.client.vue`;
  - `components/place/HourlySection.vue` (podsumowanie, przełącznik tabeli, tabela);
  - `utils/` z testami obok: `hourly-chart.ts` (budowanie opcji i podsumowania).
- Modyfikacja: `pages/place/[slug].vue`, `package.json`.

**Interfejsy (produkuje):**
- `buildHourlyOption(hours: ForecastHour[], opts: { unit: TemperatureUnit; locale: string; nowLocal: string; colors: ChartColors }): EChartsCoreOption`:
  - linia temperatury i słupki opadu na drugiej osi;
  - `connectNulls: false`;
  - `markLine` „teraz”;
  - `aria: { enabled: true, decal: { show: true } }`.
- `hourlySummary(hours: ForecastHour[], unit: TemperatureUnit, locale: string, t: Translate): string`: min i maks z godzinami oraz suma opadu, np. „Od 1,8 °C (04:00) do 7,1 °C (14:00), opad razem 3,4 mm”.
- `ChartColors` czytane z tokenów CSS, więc po zmianie motywu wykres przerysowuje się w nowych kolorach.
- ECharts przez `echarts/core` z `LineChart`, `BarChart`, `GridComponent`, `TooltipComponent`, `MarkLineComponent`, `AriaComponent`, `CanvasRenderer`; komponent importowany leniwie (`defineAsyncComponent`).
- Tabela: `<table>` z `<caption>`, godzina, temperatura, opad, szansa opadu i wiatr; domyślnie ukryta, a przycisk ma `aria-expanded`.

- [x] **Krok 1:** testy:
  - `buildHourlyOption`:
    - 48 punktów;
    - `null` zostaje `null` w danych serii;
    - `markLine` na `nowLocal`;
    - jednostka `°F` przeliczona;
  - `hourlySummary` z przykładowych danych daje dokładny tekst, a z samymi `null` daje komunikat „brak danych”;
  - `HourlySection`: przycisk pokazuje tabelę z 48 wierszami, axe bez naruszeń.
- [x] **Krok 2:** testy dają FAIL.
- [x] **Krok 3:** instalacja `echarts` i `vue-echarts` (zgoda Q13), implementacja.
- [x] **Krok 4:**
  - testy zielone;
  - `pnpm --filter @weatherhub/web build`: kod ECharts nie występuje w chunkach ładowanych przez `/pl/index.html` (grep w `dist/_nuxt` po `echarts` i mapa wejść z `.output`);
  - rozmiar chunka wykresu (gzip) zapisany tutaj;
  - w przeglądarce oba motywy i `prefers-reduced-motion`.
- [x] **Krok 5:** gate, Fable (medium), commit `feat(web): add the 48-hour chart with a data table`, PR, CI i DeepSeek, merge. Zrobione: PR #41 (Fable approve, poprawki w `20ae713`; DeepSeek approve bez uwag); na produkcji wykres, podsumowanie i tabela dla Krakowa i Tokio, bez błędów w konsoli.
- Wynik kroków 1–4 (2026-12-18):
  - Kolejność jak w zadaniu 7: testy i kod pisane razem, bez osobnego przebiegu FAIL.
  - Odstępstwa od interfejsu:
    - `buildHourlyOption` ma dodatkowo `labels` (teraz, nazwy serii, opis dla czytników z podsumowaniem), `animation` (fałsz przy `prefers-reduced-motion`) i `narrow` (na telefonie godzina na osi co 12 h, nie co 6 h);
    - wykres ładuje się przez `<LazyHourlyChart>` (leniwy komponent Nuxta), a nie `defineAsyncComponent`;
    - godziny w podsumowaniu mają dzień („pt 18, 04:00”), bo w 48 godzinach się powtarzają;
    - bez opadu w danych podsumowanie podaje sam zakres; bez temperatur mówi „Model nie podał prognozy godzinowej.”
  - Kolory wykresu czytane z tokenów `--wh-*` i odświeżane przez `MutationObserver` na klasie `<html>`. Północ i „teraz” to linie `markLine`; „teraz” wyżej niż nazwy dni, żeby się nie nakładały.
  - Testy komponentów zastępują wykres (`mockComponent`), bo happy-dom nie ma canvasu; opcje wykresu testuje `hourly-chart.spec.ts`.
  - Build: kod ECharts tylko w jednym chunku, który importuje leniwie chunk strony miejsca; `/pl/index.html` go nie wczytuje. Rozmiar: 554 KB, 186 KB gzip (`LineChart`, `BarChart`, siatka, tooltip, `markLine`, `aria`, canvas).
  - DDEV (Chromium): Kraków na 1280 px i 390 px, ciemny motyw z °F i `prefers-reduced-motion`, Tokio; brak błędów w konsoli, brak poziomego przewijania strony (tabela przewija się w swoim regionie), CLS 0,003–0,008.

### Zadanie 9: Start i „Twoje miejsca”

**Gałąź:** `feat/web-saved-places`.

**Pliki:**
- Nowe w `apps/web/app/`:
  - `stores/places.ts` ze spec;
  - `components/home/`: `SavedPlaces.vue`, `SavedPlaceCard.vue`, `NowCard.vue`, `EmptyPlaces.vue`.
- Modyfikacja: `pages/index.vue`, `components/place/SavePlaceButton.vue` (włączenie), `pages/place/[slug].vue`, `components/layout/AppNav.vue` (link „Prognoza”).

**Interfejsy (produkuje):**
- `SavedPlace`: `{ id: number; names: { pl?: string; en?: string }; admin1: string | null; country: string | null; latitude: number; longitude: number }`.
- `usePlacesStore()`:
  - stan `places: SavedPlace[]`, `MAX_PLACES = 20`;
  - `add(place: SavedPlace): 'added' | 'exists' | 'full'`;
  - `remove(id: number): void`;
  - `has(id: number): boolean`;
  - `setName(id: number, lang: 'pl' | 'en', name: string): void`;
  - zapis w `weatherhub:places:v1`; przy odczycie odrzucone złe wpisy, duplikaty i nadmiar ponad 20.
- `SavedPlaceCard`:
  - pobiera `/api/forecast` dla swoich współrzędnych;
  - brakującą nazwę w bieżącym języku dobiera z `/api/places/:id?lang=`;
  - błąd karty nie psuje pozostałych kart;
  - przycisk „Usuń” z nazwą miejsca w `aria-label`.
- `NowCard`: pierwsze zapisane miejsce, inaczej ostatnio oglądane, inaczej `EmptyPlaces` z zachętą do wyszukania.
- Pełna lista miejsc pyta API najwyżej 20 razy naraz przy otwarciu Startu, a odpowiedzi przychodzą z cache API.

- [x] **Krok 1:** testy:
  - `add` 21. miejsca daje `'full'`, a ponowne dodanie daje `'exists'`;
  - magazyn z 25 poprawnymi wpisami daje 20;
  - obiekt zamiast tablicy daje `[]`;
  - wpis bez `id` jest pomijany;
  - `SavedPlaceCard`: błąd 503 jednej karty pokazuje komunikat w tej karcie, a pozostałe karty mają dane;
  - po zmianie języka karta z `names: { pl }` pyta `/api/places/:id?lang=en` raz i zapisuje nazwę;
  - `SavePlaceButton` przełącza `has(id)`;
  - axe bez naruszeń dla Startu z miejscami i bez miejsc.
- [x] **Krok 2:** testy dają FAIL.
- [x] **Krok 3:** implementacja według makiety „Start (etap 2)”.
- [x] **Krok 4:** testy zielone. W DDEV: dodanie, usunięcie i zmiana języka; dwie karty przeglądarki zsynchronizowane; tryb prywatny przeglądarki.
- [x] **Krok 5:** gate, Fable (medium), commit `feat(web): add saved places and the now card on the start page`, PR, CI i DeepSeek, merge (PR #42, 2026-12-18).
- Wynik kroków 1–4 (2026-12-18):
  - Kolejność jak w zadaniach 7 i 8: testy i kod pisane razem.
  - Magazyn `usePlacesStore` trzyma też ostatnio oglądane miejsce: `weatherhub:last-place:v2` z `id`, `names: { pl?, en? }` i współrzędnymi (v1 miał jedną nazwę w języku wizyty i nie miał współrzędnych, więc jest pomijany). Strona miejsca dopisuje nazwę w bieżącym języku do ostatniego i do zapisanego miejsca. Odczyt jest łagodny: złe wpisy, powtórki i nadmiar ponad 20 odpadają, reszta zostaje.
  - Nazwa brakująca w bieżącym języku: `usePlaceName` pyta `/api/places/:id?lang=` raz na stronę (karta „Teraz” i karta miejsca dzielą to pytanie) i zapisuje wynik.
  - Prognoza dla kart: `useForecast` z jednym zapytaniem na punkt przez 5 minut, więc pierwsze miejsce w karcie „Teraz” i na liście to jedno zapytanie.
  - Odstępstwa od makiety: tytuł „Teraz: Kraków” zamiast „Teraz w Krakowie” (bez odmiany nazw); bez miejsc i bez ostatnio oglądanego karta „Teraz” znika, a sekcja „Twoje miejsca” zachęca do wyszukania (`EmptyPlaces`); „Dodaj miejsce” przenosi fokus do wyszukiwarki.
  - „Dodaj do moich miejsc”: tylko dla miejsca z id (nie dla „Moja lokalizacja”). Dodanie i usunięcie są ogłaszane; pełna lista (20) daje widoczny komunikat. Po usunięciu karty fokus wraca na nagłówek „Twoje miejsca”.
  - Nawigacja: „Prognoza” prowadzi do ostatnio oglądanego miejsca i jest zaznaczona na każdej stronie miejsca.
  - Bez przesunięć układu: skrypt w `<head>` (`NOW_HINT_SCRIPT`) oznacza stronę, gdy przeglądarka ma zapisane albo oglądane miejsce, i Start trzyma miejsce na kartę „Teraz” do odczytu magazynu; na telefonie nawigacja ma zawsze własny wiersz; przycisk zapisu ma zaślepkę na czas ładowania.
  - Nazwy brakujące w bieżącym języku idą z tej samej puli co prognozy, więc czekają: karta pyta o nazwę dopiero po swojej prognozie, po jednej naraz, a po 429 reszta kolejki czeka tyle, ile każe API (bez nagłówka minutę), i pyta dalej (bez miejsc usuniętych w międzyczasie); nazwy po nieudanej prognozie nie są pobierane. Zapisanie miejsca bierze też nazwę w drugim języku, jeśli jest znana z ostatnio oglądanego.
  - Ryzyko (świadomie): limit API 10 nowych miejsc na minutę. Wpisy cache starsze niż okno nieświeżości (48 h) to nowe miejsca, więc przy ponad 10 takich zapisanych miejscach część kart dostanie 429 z czasem oczekiwania i własnym „Spróbuj ponownie”. Nieświeże wpisy przychodzą bez limitu.
  - DDEV (Chromium, tryb incognito): Start z 4 miejscami i bez miejsc na 1280 px i 390 px, oba języki (nazwy dobrane po angielsku: Krakow, Gdansk, Lisbon); strona miejsca z przyciskiem; brak błędów w konsoli; CLS 0–0,005 na Starcie i 0,004–0,01 na stronie miejsca. Synchronizacja dwóch kart przeglądarki sprawdzona testami przez zdarzenie `storage`, nie w dwóch prawdziwych kartach.

### Zadanie 10: Źródła danych, stopka, domknięcie etapu

**Gałąź:** `feat/web-sources`.

**Pliki:**
- Nowe: `apps/web/app/pages/sources.vue`.
- Testy: `apps/web/test/components/sources.spec.ts`.
- Modyfikacja:
  - `components/layout/AppFooter.vue`;
  - `i18n/locales/*.json`;
  - `README.md` (sekcja „Front”: stos, design system, i18n, testy, Storybook);
  - `.claude/docs/master-plan.md` (etap 2 zrobiony);
  - ten plan (wyniki).

**Interfejsy (produkuje):**
- Strona `/pl/sources` i `/en/sources` (prerenderowana) z sekcją Open-Meteo:
  - co bierzemy: prognoza i wyszukiwanie miejsc;
  - licencja CC BY 4.0 z linkiem;
  - nazwy miejsc z GeoNames (CC BY 4.0);
  - jak często odświeżamy: 15 min, 1 h i 30 dni;
  - informacja o cache i nieświeżych danych.

  Pozostałe źródła z makiety (IMGW, GIOŚ, mapy) dochodzą w swoich etapach.
- Stopka: podpis źródeł używanych w etapie 2 i linki: Źródła danych, GitHub. „Polityka prywatności” wchodzi w etapie 3.

- [x] **Krok 1:** testy:
  - strona ma link do licencji CC BY 4.0 i nazwę Open-Meteo w obu językach;
  - stopka na każdej stronie ma link do `/<locale>/sources`;
  - axe bez naruszeń.
- [x] **Krok 2:** testy dają FAIL, potem implementacja i testy zielone.
- [x] **Krok 3:** przegląd całego etapu w DDEV:
  - Start, wyszukiwanie, miejsce, wykres, zapis miejsca, zmiana języka, jednostek i motywu;
  - samą klawiaturą i na 390 px.

  Lista znalezisk w tym planie, poprawki w tym samym PR-ze, jeśli są małe.
- Wynik kroków 1–3 (2026-12-20):
  - `sources.spec.ts`: strona w obu językach (tytuł, Open-Meteo, GeoNames, linki do Open-Meteo i licencji, czasy odświeżania, axe na całej stronie), przełącznik języka prowadzi do `/en/sources`; stopka montowana osobno, bo przełączanie aplikacji między dwiema stronami w kolejnych testach psuje renderer testowy (`nextSibling` of null). Że stopka jest na każdej stronie, zapewnia układ `default.vue`.
  - Treść strony opisuje stan z kodu API: warunki teraz 15 min, prognoza 1 h, wyszukiwanie i nazwy 30 dni, nieświeża kopia prognozy najwyżej około dwóch dni (48 h okna po 15 min albo 1 h świeżości). Linki w tekście i w stopce są podkreślone (WCAG 1.4.1; Tailwind zdejmuje podkreślenie). Link do GitHuba prowadzi do repo (publiczne).
  - README: nowa sekcja „Front end” (strony, design system, języki, stan, wykres, dostępność, testy, Storybook).
  - Przegląd w DDEV (Chromium, 390 px, sama klawiatura): wyszukiwanie („Krak”, pierwszy wynik podświetlony, Enter go wybiera, strzałka w dół idzie do drugiego), strona miejsca z wykresem i tabelą (48 wierszy), zapis miejsca, jednostki strzałkami w oknie, motyw, zmiana języka na tej samej stronie, Start z kartą „Teraz” i listą. Fokus widoczny na każdym elemencie, bez błędów w konsoli. Strona źródeł: CLS 0,058 tylko na serwerze deweloperskim (wstrzykiwanie CSS), na buildzie statycznym 0,000 na 1280 i 390 px, w obu motywach.
  - Znaleziska: brak błędów do poprawy w tym etapie.
  - Po review Fable całego etapu (2026-12-20, approve): link „Źródła danych” także w głównej nawigacji (plan, linia o nawigacji etapu 2) i w karcie „O danych” na stronie miejsca; link do GitHuba w stopce zostaje (Fable najpierw proponował go zdjąć, zakładając prywatne repo, ale repo jest publiczne); zdanie o nieświeżych danych doprecyzowane (kopia prognozy najwyżej sprzed około dwóch dni, godzina na stronie miejsca). Odłożone do audytu WCAG w etapie 3: fokus na `#main` po nawigacji w aplikacji (dziś zostaje na klikniętym linku; nie jest to błąd 2.1 AA). Bez zmian: wspólna klasa linków w tekście i wspólne „prędkość z kierunkiem” dla `NowCard` i `CurrentConditions` (kosmetyka).
- [x] **Krok 4:** gate, Fable (medium) na całości etapu (`git diff` od początku etapu), commit `feat(web): add the data sources page and close stage 2`, PR, CI i DeepSeek, merge, smoke produkcji. Etap 2 w `master-plan.md` zaznaczam dopiero po zadaniu 11. Zrobione: PR #44 (merge f436c89, deploy i smoke OK, 2026-12-20).

### Zadanie 11: Nazwa najbliższego miejsca dla „Moja lokalizacja”

Dodane 2026-12-18 na prośbę Łukasza. Ta sama tabela posłuży w etapie 4 do nazwy miejsca po kliknięciu w mapę.

**Gałąź:** `feat/nearest-place`.

**Cel:** strona `/pl/place/@50.06,19.94` pokazuje w nagłówku najbliższą miejscowość (np. „Kraków”) i jej region, a „Moja lokalizacja” zostaje tylko wtedy, gdy w pobliżu nie ma żadnej.

**Do ustalenia przed kodem (pytania do Łukasza):**
- który plik GeoNames (np. `cities1000` albo `cities500`), czyli rozmiar tabeli na hostingu;
- czy nazwy po polsku i angielsku z `alternateNames` (duży plik) czy tylko nazwa główna;
- maksymalna odległość, powyżej której zostaje „Moja lokalizacja”;
- jak tabela trafia na produkcję (import w CI przy deployu czy jednorazowo) i jak często ją odświeżać.

**Szkic:**
- tabela miejsc w MariaDB (migracja Drizzle) z indeksem po szerokości i długości;
- import z pliku GeoNames skryptem, idempotentny;
- `GET /api/places/nearest?lat=&lon=&lang=` w tym samym kształcie co `GET /api/places/:id`, limity jak dla wyszukiwania;
- front: `usePlaceForecast` dla współrzędnych pyta o najbliższe miejsce, błąd albo brak wyniku daje „Moja lokalizacja”;
- GeoNames (CC BY 4.0) jest już na stronie „Źródła danych” z zadania 10.

- [x] **Krok 1:** odpowiedzi na pytania wyżej, potem rozpisanie kroków i testów w tym planie.
- Decyzje (Łukasz, 2026-12-20):
  - dane: `cities500` (świat, od 500 mieszkańców) i wszystkie miejscowości z `PL.zip` (ok. 48 tys., także wsie bez liczby ludności), bez opuszczonych, historycznych i zniszczonych (`PPLQ`, `PPLH`, `PPLW`, `PPLCH`); razem ok. 275 tys. wierszy;
  - tabela trzyma tylko id GeoNames, nazwę główną, kod kraju i współrzędne; nazwę po polsku i angielsku daje istniejące `GET /api/places/:id?lang=` (sprawdzone na 5 losowych wsiach z `PL.zip`: Open-Meteo zna je po id);
  - najwyżej 5 km, dalej zostaje „Moja lokalizacja”;
  - import poleceniem API (`dist/geonames-import.js`), które samo pobiera pliki z GeoNames; deploy uruchamia je z `--if-empty` (tylko pusta tabela), a odświeżenie ręcznie co kilka miesięcy, bez crona. Błąd importu nie zatrzymuje deployu: bez tabeli strona pokazuje „Moja lokalizacja”.
- Kroki:
  - tabela `geo_places` (migracja Drizzle): `id` (PK), `name`, `country_code`, `latitude` `decimal(7,5)`, `longitude` `decimal(8,5)`, indeks `(latitude, longitude)`;
  - `geonames-import`: pobranie obu zipów, rozpakowanie strumieniem (`zlib`, bez nowej zależności), filtr klasy `P`, bez powtórek id, ładowanie partiami do tabeli roboczej i podmiana `RENAME TABLE`, więc odczyty nigdy nie widzą połowy danych; testy: parser wiersza, filtr, czytnik zip na małym archiwum, `--if-empty`;
  - `GET /api/places/nearest?lat=&lon=&lang=`: prostokąt ±5 km w SQL, najbliższy po odległości po kole wielkim w kodzie, potem `lookup(id, lang)` (ten sam kształt i cache, limit nowych miejsc jak dla `/:id`); brak miejsca w 5 km to 404 `place_not_found`; testy jednostkowe i integracyjny na MariaDB (najbliższe, granica 5 km, przejście przez południk 180°);
  - front: strona współrzędnych pyta o najbliższe miejsce i pokazuje jego nazwę i region; błąd albo 404 zostawia „Moja lokalizacja”; adres i przycisk zapisu bez zmian;
  - deploy: `ensure-api.sh geonames <dir>` po migracjach, z limitem czasu, błąd tylko w logu; README (tabela, import, odświeżanie).
- [x] **Krok 2:** testy, implementacja, gate, Fable (medium), PR, CI i DeepSeek, merge, sprawdzenie na produkcji; etap 2 zaznaczony w `master-plan.md`.
- Zmiany po pierwszym imporcie (2026-12-20): w środku Krakowa najbliższa była dzielnica („Śródmieście”, `PPLX`), a na Ursynowie „Ursynów” (w GeoNames zwykłe `PPL`). Dlatego:
  - bez `PPLX` (części miejscowości);
  - kolumna `shown_id`: miejsca w mieście na prawach powiatu (kod powiatu TERYT od 61, np. Kraków 1261, Warszawa 1465) dostają id najludniejszego miejsca tego powiatu, czyli samego miasta; endpoint zwraca `shown_id`. Sprawdzone lokalnie: Stare Miasto, Nowa Huta → Kraków; Ursynów, Śródmieście → Warszawa; tuż za granicą miasta „Mysiadło”;
  - 404 dla najbliższego ma własny komunikat „No place within 5 km”.
- Wynik lokalny: 268 501 miejsc w ok. 16 s; strona `@50.06,19.94` pokazuje „Kraków” z regionem i współrzędnymi punktu, morze „Moja lokalizacja”.
- Fable: budżet czasu joba deploy (import ucięty po 5 min), nazwa nie blokuje prognozy (czeka najwyżej 1,5 s, potem dochodzi), jeden import naraz (`GET_LOCK`), filtrowany kod błędu; poprawione.
- PR #45, DeepSeek: approve; uwagi (osierocone `geo_places_old` po przerwanym ręcznym odświeżeniu, sformułowanie w README) poprawione w PR zamykającym etap.
- Produkcja (2026-12-20): pierwszy deploy wymagał `install-server.sh` (zmienione skrypty serwera), potem `geonames: imported 268501 places`; `/api/places/nearest` daje Kraków, Warszawę, Radomyśl Wielki, a Bałtyk 404 i „Moja lokalizacja”.
