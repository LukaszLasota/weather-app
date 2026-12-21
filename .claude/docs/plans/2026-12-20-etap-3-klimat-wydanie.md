# Etap 3: Klimat i wydanie publiczne — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** „dziś na tle 30 lat” dla każdego miejsca (norma 1991–2020, odchylenia ostatnich 30 dni), potem wydanie WeatherHub jako gotowe portfolio: polityka prywatności, testy e2e, audyt WCAG 2.1 AA i Lighthouse, publiczny Storybook, README ze zrzutami, tag `v2.0.0`.

**Architektura:** norma liczona w API z danych dziennych ERA5 (Open-Meteo, archiwum), per oczko siatki 0,25°. Surowe dni służą tylko do policzenia statystyk; w bazie zostają gotowe statystyki per oczko i dzień kalendarza (`MM-DD`), na stałe. Zapas z NASA POWER (bez klucza) per oczko 0,5°, gdy pula Open-Meteo na klimat się skończy albo pobranie się nie uda. Nocne wypełnianie oczek polskich miast poleceniem API uruchamianym z crona. Front: karta na stronie miejsca i podstrona klimatu z wykresami ECharts.

**Stos:** bez zmian względem etapu 2. Nowa zależność (zgoda 2026-12-20): `@playwright/test` (dev), w zadaniu 6.

**Spec:**
- [../master-plan.md](../master-plan.md): wiersz „3 Klimat i wydanie”, decyzje G1, G7 i G10 w [../open-questions.md](../open-questions.md).
- Makieta „Klimat” z 2026-12-15 (canvas „WeatherHub”): etap 3 robi jej uproszczoną część (Q1 niżej). Słupki od 1940, trend, rekordy dnia i porównanie miast to etap 4.
- Decyzje z rozmowy 2026-12-20 (sekcja „Decyzje”).

## Global Constraints

- Obowiązuje wszystko z „Global Constraints” etapów 0–2: gałąź z `main` i PR na każde zadanie, kod i commity po angielsku, **każdy merge wdraża na produkcję**, sekrety i dane serwera nigdy w repo, przed instalacją pytamy.
- Tylko źródła bez klucza i konta. Open-Meteo i NASA POWER wyłącznie z backendu.
- Budżet Open-Meteo bez zmian: 5000 wywołań dziennie (połowa darmowego limitu 10 000). Klimat bierze z niego najwyżej tyle, żeby po rezerwacji w oknie dnia zostało 1000 na prognozę.
- Norma 1991–2020 się nie zmienia: statystyki w bazie bez terminu ważności. Migracje tylko dodają i mają `IF NOT EXISTS`.
- Odpowiedź API jest metryczna. Front przelicza jednostki jak w etapie 2.
- WCAG 2.1 AA jak w etapie 2: każdy wykres ma podsumowanie tekstowe i tabelę, kolory cieplej/chłodniej różnią się jasnością, nie tylko barwą.
- Każde źródło danych z podpisem na stronie „Źródła danych” (Open-Meteo ERA5: CC BY 4.0; NASA POWER: podziękowanie wg ich zasad, sprawdzone w zadaniu 2).

## Decyzje (rozmowa 2026-12-20)

- **Q1 Zakres:** tylko „dziś na tle 30 lat” i odchylenia od normy; bez archiwum od 1940, trendu na dekadę i porównania miast (etap 4).
- **Q2 Okres odniesienia:** stała norma WMO 1991–2020.
- **Q3 Gdzie:** karta „Na tle normy” na stronie miejsca i podstrona `/place/<miejsce>/climate`.
- **Q4 Treść:**
  - dziś i 7 dni prognozy (maks., min.) na tle pasma z tych samych dni kalendarza ±7 dni w latach 1991–2020: średnia, zakres 10–90%, rekordy z rokiem;
  - zdanie typu „dziś cieplej niż w 9 na 10 lat”;
  - ostatnie 30 dni jako odchylenie od normy dzień po dniu.
- **Q5 Zmienne:** temperatura (maks., min., średnia) i opad; śnieg tylko, gdy jest (zimą), z dopiskiem „szacunkowo”.
- **Q6 Testy:** `@playwright/test` w CI, Lighthouse ręcznie przez `npx` przed wydaniem, wyniki w README.
- **Q7 Polityka prywatności:** strona `/privacy` (PL/EN), administrator: imię i nazwisko Łukasza i adres e-mail, który poda przy zadaniu 4.
- **Q8 v1:** stary adres v1 już nie istnieje w DNS, nic nie robimy.
- **Q9 Dane i limity:**
  - Open-Meteo ERA5 jako główne źródło, statystyki per oczko 0,25° na stałe;
  - pierwsze pobranie oczka: od razu pełne 30 lat (zmiana 2026-12-20 po pomiarze: przy 5 zmiennych Open-Meteo liczy połowę, więc to ok. 390 wywołań, a okno ±45 dni ok. 100). Potem oczko jest gotowe na zawsze, bez dociągania i śledzenia pokrycia;
  - nasz limit minutowy to 300, więc pobieranie idzie w tle w 6 paczkach po 5 lat (ok. 65 wywołań każda), w ok. 2 minuty; strona w tym czasie pokazuje „przygotowujemy normę”, a od zadania 2 przybliżenie z NASA POWER;
  - pula klimatu do 4000 wywołań dziennie, wspólna dla aplikacji; 1000 zawsze zostaje dla prognozy (dziś zużywa ok. 40);
  - limit na osobę (IP) dla nowych oczek, jak limit nowych miejsc prognozy;
  - nocny cron (kawałek etapu 4, tylko dla klimatu) wypełnia oczka polskich miast od ok. 20 tys. mieszkańców, potem resztę Polski;
  - zapas NASA POWER (jedno zapytanie na 30 lat, siatka ok. 50 km) z dopiskiem „przybliżenie”; komunikatu „wróć jutro” nie ma;
  - płatne Open-Meteo odpada (klucz), Copernicus wymaga konta, Meteostat i NOAA mają za mało polskich stacji, rekordy stacji IMGW w etapie 4.
- **Q10 „Klimat” w nawigacji:** ostatnio oglądane miejsce, bez niego wyszukiwarka z podpowiedzią.
- **Q11 Kolejność:** zadania niżej, każde osobny PR z pełną procedurą (gate, Fable medium, PR, CI, DeepSeek, merge, produkcja).

Fakty z rozeznania (Fable, 2026-12-20):
- Open-Meteo liczy zapytania wagowo: `liczba dni / 14 × liczba zmiennych / 10`, ułamkowo, ale najmniej 1 na zapytanie. Zmierzone nagłówkiem `X-RateLimit-Cost` (2026-12-20): archiwum 91 dni i 5 zmiennych = 3,25; 14 dni = 1,0; 1 dzień = 1,0; prognoza z `past_days=31` i 8 dniami, 5 zmiennych = 1,39. Archiwum ma dane do dnia bieżącego.
- Climate API Open-Meteo to modele CMIP6, nie obserwacje, więc nie nadaje się na normę.
- NASA POWER (`power.larc.nasa.gov`, daily point): 1991–2020 z 4 zmiennymi dla Warszawy to 720 KB w 1,8 s; prośba o jedno zapytanie na oczko 0,5° i bez powtórek.

## Zadanie 1: API klimatu (ERA5)

**Gałąź:** `feat/climate-api`.

**Cel:** `GET /api/climate?lat=&lon=` zwraca normę 1991–2020 dla oczka punktu i ostatnie 30 dni, w ramach puli i limitów.

- [x] **Krok 1:** sprawdzenie na żywo kosztów i zakresu danych (wyniki w „Fakty z rozeznania” wyżej).
- [x] **Krok 2:** schematy w `packages/shared` (`climateQuerySchema`, norma dnia, odpowiedź) i liczenie normy (czyste funkcje, testy jednostkowe):
  - dla każdego `MM-DD` (366, z 29 lutego) próbka z okna ±7 dni w każdym roku 1991–2020 (29 lutego w roku nieprzestępnym to 28 lutego), przejście przez koniec roku;
  - temperatura maks., min. i średnia: średnia, p10, p90 (percentyl liniowy); rekord dnia (najwyższe maks., najniższe min.) z rokiem, z samego dnia kalendarza;
  - opad: średnia, p90, udział dni z opadem ≥ 1 mm, rekord dnia z rokiem; śnieg: średnia i rekord dnia z rokiem.
- [x] **Krok 3:** tabela `climate_normals` (migracja `0002`): źródło, oczko (0,25°), `MM-DD`, statystyki jako JSON sprawdzany schematem z `shared`; zapis 366 wierszy naraz, odczyt dni od dziś−30 do dziś+7; testy integracyjne.
- [x] **Krok 4:** budżet i klient:
  - `BudgetService.reserve` z dziennym sufitem (klimat: najwyżej 4000 w oknie dnia);
  - klient Open-Meteo: paczka archiwum (`models=era5`, 5 zmiennych, 5 lat z zakładką ±7 dni) z dłuższym limitem czasu oraz „ostatnie dni” z prognozy (`past_days=30`, `forecast_days=8`) w punkcie siatki prognozy, cache 1 h.
- [x] **Krok 5:** przygotowanie normy w tle: kolejka w pamięci (jedno oczko naraz, najwyżej 20 w kolejce), paczka wysyłana, gdy budżet minuty pozwala, odmowa puli dnia kończy zadanie („niedostępne do jutra”); po ostatniej paczce zapis 366 wierszy. Limit na osobę przy dopisaniu nowego oczka (`ClimateQuota`: 2 na minutę, 3 na godzinę, 10 na dobę; po limicie stan `unavailable` z `retryAt`, nie błąd). Pula klimatu w budżecie: 150 na minutę, 1500 na godzinę, 4000 na dobę (2 paczki na minutę, więc oczko w ok. 3 minuty). Restart gubi niedokończone zadanie (następne wejście zaczyna od nowa).
- [x] **Krok 6:** endpoint `GET /api/climate?lat=&lon=`:
  - odpowiedź: punkt i strefa, oczko normy, stan normy (`ready` ze źródłem i okresem, `preparing`, `unavailable` z godziną ponowienia), dni od dziś−30 do dziś+7 z wartością (przeszłe i dzisiejszy z prognozy, z flagą prognozy) i normą, gdy gotowa;
  - `Cache-Control`: `no-store` bez normy (strona pyta co minutę), przy gotowej normie do godziny, ale nie dłużej niż do północy w miejscu;
  - OpenAPI i testy e2e (gotowa, przygotowywana, pula pełna, limit osoby, błąd źródła).
- [x] **Krok 7:** README (trasa, tabela, koszty, przygotowanie w tle), gate, Fable (medium), PR, CI i DeepSeek, merge, sprawdzenie na produkcji (koszt pierwszego oczka w `/api/status`). PR #47, 2026-12-20: Kraków gotowy w ok. 1,5 min, ok. 392 wywołania.

## Zadanie 2: Zapas NASA POWER i nocne wypełnianie

**Gałąź:** `feat/climate-fill`.

Fakty (2026-12-20): NASA POWER daily point (`/api/temporal/daily/point`) jest bez klucza. Całe 30 lat (`T2M,T2M_MAX,T2M_MIN,PRECTOTCORR,PRECSNOLAND`) przychodzi w jednym zapytaniu: 2,2 s, 0,9 MB, bez braków (brak to `-999`). Siatka MERRA-2 ma ½° × ⅝°. Strona prosi o jedno zapytanie na oczko i ostrzega przed blokadą przy powtarzaniu. Liczbowego limitu nie podaje (jest 429). Podpis: „NASA Langley Research Center (LaRC) POWER Project”. Śnieg (`PRECSNOLAND`) jest w mm wody, więc przeliczamy na cm (×0,7, szacunkowo). Używamy `time-standard=UTC`.

Decyzje (2026-12-20): kolejność miast z nowej kolumny `population` w `geo_places` (jednorazowy ponowny import przy deployu); noc bierze najwyżej połowę dziennej puli klimatu, czyli 5 oczek (ok. 1960 wywołań).

- [x] **Krok 1:** warunki i format NASA POWER (wyżej). Zapas tylko dla normy; ostatnie dni zawsze z prognozy Open-Meteo.
- [x] **Krok 2:** norma z NASA POWER per oczko ½° × ⅝° (kolumny oczka `decimal(6,3)`), te same statystyki ze źródłem `power`, zapisywana na stałe. Gdy oczko ERA5 nie jest gotowe, odpowiedź ma normę `power` (stan `ready`, `pending: true`, dopóki ERA5 się przygotowuje). Oczko z ERA5 ma zawsze pierwszeństwo. Jedno pobranie naraz na oczko, limit globalny (np. 60 nowych oczek POWER na godzinę) i limit osoby (wspólny z nowymi miejscami).
- [x] **Krok 3:** `population` w `geo_places` (migracja, import zapisuje liczbę mieszkańców; `--if-empty` importuje też, gdy kolumna jest pusta); polecenie `dist/climate-fill.js`: oczka ERA5 miejsc w Polsce w kolejności największego miejsca w oczku, bez gotowych; do 5 oczek na noc, czeka na okna godziny; jedna linia wyniku.
- [x] **Krok 4:** `ensure-api.sh climate-fill` i wpis crona na serwerze (02:30, zawsze po północy UTC), opis w README; testy skryptów.
- [ ] **Krok 5:** gate, Fable, PR, CI i DeepSeek, merge, produkcja (ponowny import z liczbą mieszkańców, pierwsza noc).

## Zadanie 3: Front klimatu

- karta „Na tle normy” na stronie miejsca (dziś: wartość, pasmo, zdanie „cieplej niż w X na 10 lat”), link do podstrony;
- podstrona `/place/<miejsce>/climate`: dziś i 7 dni na tle pasma, 30 dni odchyleń (słupki), tabela danych, podsumowanie tekstowe, śnieg tylko, gdy jest;
- „Klimat” w nawigacji (ostatnie miejsce albo wyszukiwarka), stany ładowania, błędu i „przybliżenie” dla NASA POWER;
- makiety wersji etapu 3 w canvasie przed kodem widoków;
- PL/EN, testy komponentów i axe, Storybook.

Branch `feat/climate-front`. Makiety: canvas „WeatherHub – makiety”, rząd „Etap 3” (zaakceptowane 2026-12-20).

- [x] **Krok 1:** logika i dane: `utils/climate.ts` (ocena dnia w 5 stopniach: poza 10./90. percentylem „w 9 na 10 lat”, ±1,5 °C „w normie”; skala pasma; tydzień; 30 dni odchyleń; sumy opadu i śniegu, czy pokazać śnieg; dane do podsumowania), różnica temperatur i śnieg w `utils/units.ts`, `useClimate` (pobranie, sprawdzenie kształtu, dopytywanie co 15 s do 5 min przy `preparing` i `pending`, bez dopytywania przy `unavailable`); testy.
- [x] **Krok 2:** komponenty `components/climate/`: pasek normy, karta „Na tle normy” (strona miejsca), wykres tygodnia z przełącznikiem maks./min. i tabelą, 30 dni odchyleń, opad i śnieg, rekordy dnia, stany (przybliżenie NASA POWER, przygotowywanie, limit z godziną, błąd); testy z axe, Storybook.
- [x] **Krok 3:** strony: `place/[slug].vue` → `place/[slug]/index.vue`, nowa `place/[slug]/climate.vue`, `/climate` bez miejsca (ostatnie miejsce albo wyszukiwarka), „Klimat” w nawigacji, wyszukiwarka z celem „klimat”; PL/EN; testy stron.
- [x] **Krok 4:** gate, sprawdzenie w przeglądarce (DDEV, PL i EN, jasny i ciemny, telefon), Fable (medium), PR, CI i DeepSeek, merge, sprawdzenie na produkcji. W tym PR także poprawka z przeglądu #48 (limit czasu pierwszych zapytań `climate-fill`).

## Zadanie 4: Polityka prywatności

`/privacy` (PL/EN), link w stopce. Treść z faktów z kodu: brak ciasteczek i analityki, `localStorage`, IP tylko w pamięci na limity, logi hostingu, współrzędne do Open-Meteo i NASA POWER, administrator. Adres e-mail od Łukasza przy tym zadaniu.

## Zadanie 5: Testy e2e

`@playwright/test` (dev), testy na buildzie statycznym z API na atrapie Open-Meteo, w CI. Ścieżki: szukaj → miejsce → zapisz, moja lokalizacja, klimat, zmiana języka, axe na każdej stronie.

Zrobione (2026-12-21): `apps/web/e2e`, 66 testów (desktop i telefon), job `e2e` w CI, wymagany przed deployem.

## Zadanie 6: Audyt WCAG 2.1 AA i Lighthouse

Przegląd ręczny (klawiatura, czytnik, 390 px, oba motywy) i Lighthouse przez `npx` na produkcji; poprawki, w tym fokus na `#main` po nawigacji w aplikacji (zaległość z etapu 2). Wyniki w README.

Zrobione (2026-12-21): `docs/accessibility.md`; fokus na `#main` po nawigacji (test e2e), prognoza 16 dni bez przewijania w bok przy tekście 200%, `robots.txt` i opis strony (SEO 82 → 100). Czytnik sprawdzony przez drzewo dostępności, nie prawdziwym czytnikiem. Liczby Lighthouse do README w zadaniu 8, zmierzone na produkcji po wdrożeniu.

## Zadanie 7: Publiczny Storybook

Build Storybooka w paczce deployu pod `/storybook/`, link w README i stopce strony „Źródła danych”, sprawdzenie, że nie łączy się z niczym poza naszą domeną.

Zrobione (2026-12-21): `pack.sh` dokłada build do `web/storybook/` z własnym `.htaccess` (`X-Frame-Options: SAMEORIGIN`, bo historie są w ramce; reszta strony zostaje przy DENY; `no-cache`), smoke sprawdza stronę Storybooka i nagłówek ramki. Link w stopce (prerender go pomija) i w README w linii „Live” (zgoda 2026-12-21: wyjątek od listy zakazanej obejmuje tę jedną linię z obydwoma linkami). Sprawdzone na paczce: 28 historii w obu motywach, zero zapytań poza domenę, zero 404. Storybook dzieli z aplikacją domenę, więc `.storybook/preview-head.html` daje historiom pamięć tylko na wizytę i blokuje ciasteczka (inaczej przełącznik motywu nadpisywał ustawienia, a i18n ustawiał ciasteczko języka na `en`); strona prywatności mówi, że Storybook trzyma w przeglądarce tylko swój układ panelu.

## Zadanie 8: README do portfolio

Zrzuty robione przez Playwright (oba motywy, telefon i komputer), schemat architektury, najważniejsze decyzje, jak uruchomić lokalnie, wyniki Lighthouse i audytu.

Do dopisania w „Decisions” (zgoda 2026-12-21): jedno zdanie, dlaczego modularny monolit, a nie mikroserwisy.

Zrobione (2026-12-21): zrzuty `apps/web/scripts/screenshots.mjs` (Playwright, produkcja, 2 komputer + 2 telefon, oba motywy) w `docs/screenshots/`; w README zrzuty, Lighthouse z produkcji (dostępność, dobre praktyki, SEO 100; wydajność 88–96 telefon, 100 komputer) i decyzja o modularnym monolicie.

Zrobione wcześniej (2026-12-21, na prośbę): nowe README i `docs/`; w tym zadaniu dochodzą zrzuty, link do wersji live, odznaka Playwrighta i wyniki Lighthouse oraz audytu.

Decyzja (2026-12-21): README krótkie, pod portfolio: nazwa, jedno zdanie, link do wersji live, zrzuty; rząd ikonek technologii (skillicons.dev: Vue, Nuxt, NestJS, TS, Tailwind, Vitest, pnpm, GitHub Actions; odznaki shields.io: MariaDB, Drizzle, ECharts, Playwright bez logo); „co potrafi” w kilku punktach; schemat architektury w Mermaid; 3–4 decyzje po jednym zdaniu; „uruchom lokalnie” w kilku liniach; linki do dokumentacji. Szczegóły z obecnego README (223 linie) przechodzą do `docs/` po angielsku: `api.md` (endpointy, cache i budżet, normy klimatu), `operations.md` (logi, metryki, skalowanie), `deployment.md` (deploy, migracje, GeoNames, serwer), `development.md` (DDEV, testy).

## Zadanie 9: Wydanie

Tag `v2.0.0`, GitHub Release z opisem, etap 3 zaznaczony w `master-plan.md`, opis projektu „pogoda i klimat z otwartych danych publicznych” na stronie startowej i w README.

Zrobione (2026-12-21): hasło strony startowej (PL/EN) i pierwsze zdanie README mówią o pogodzie i klimacie, etap 3 zaznaczony w `master-plan.md`. Po wdrożeniu: nowy zrzut strony startowej, potem tag `v2.0.0` i GitHub Release (za zgodą).
