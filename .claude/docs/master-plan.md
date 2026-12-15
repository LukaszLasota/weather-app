# WeatherHub (Weather App 2.0): główny plan

Stan na 2026-12-15. Ten plik zastępuje wcześniejszy `refactor-plan.md` (refaktor obecnej aplikacji Vue + Firebase).
Decyzje z uzasadnieniem: [open-questions.md](open-questions.md). Opis obecnego kodu (v1): [project-overview.md](project-overview.md).

## Cel

Projekt do portfolio. Profil: **fullstack z mocnym naciskiem na front (Vue)**. Rozbudowana aplikacja pogodowa
z własnym backendem na Node, bez Firebase i bez zakładania kont w zewnętrznych usługach. Dane pobierane
wyłącznie z darmowych API, które nie wymagają klucza ani rejestracji.

## Decyzje podjęte

| Obszar | Decyzja |
|---|---|
| Nazwa | WeatherHub |
| Profil projektu | fullstack, nacisk na front |
| Główne źródło danych | Open-Meteo (prognoza, archiwum, jakość powietrza, geokodowanie) |
| Zasięg | cały świat; dla miejsc w Polsce dodatki: ostrzeżenia IMGW, stany rzek, jakość powietrza ze stacji GIOŚ |
| Architektura | Nuxt 4 + osobne API w Node, monorepo ze wspólnymi typami |
| Framework API | NestJS |
| Baza danych | MySQL/MariaDB (hosting współdzielony cyber_Folks nie ma PostgreSQL). Lokalnie w DDEV ten sam silnik i wersja co na produkcji (do sprawdzenia w etapie 0). ORM Drizzle (sterownik `mysql2`) |
| Biblioteki | pnpm workspaces, Pinia, `@nuxtjs/i18n`, MapLibre GL, ECharts, Tailwind 4 (przez `@tailwindcss/vite`), Reka UI, Drizzle |
| Wersje | Nuxt 4 (stabilny; Nuxt 5 dopiero po wydaniu stabilnym), TypeScript 6.0.x w całym monorepo (vue-tsc i NestJS nie obsługują jeszcze TS 7), Node 24 (build Nuxta wymaga ≥ 24.15) |
| Repozytorium | obecne `weather-app`; stan v1 jako tag `v1`; każda zmiana na nowej gałęzi z `main`, merge przez pull request |
| Hosting | produkcja: hosting współdzielony cyber_Folks (pakiet z SSH, czyli nie START; serwer WWW LiteSpeed); lokalnie: DDEV w WSL |
| Wdrożenie | Nuxt budowany statycznie (`nuxt generate`, dynamiczne strony przez `200.html` i regułę w `.htaccess`). Na produkcji jeden proces Node: API NestJS (moduł „Aplikacje Node.js” w DirectAdmin albo `nohup` z watchdogiem w cronie; wybór po odpowiedzi supportu). API nie zakłada, że działa bez przerwy: zadania cykliczne i kolejka (tabela zadań w bazie) uruchamiane systemowym cronem (zadanie maks. 60 min). Proxy `/api` w `.htaccess`. SSR można włączyć później (np. na VPS) zmianą konfiguracji |
| Wydanie | publiczna wersja na cyber_Folks po etapie 3 (z modułem klimatycznym); kolejne funkcje dokładane na żywo |
| Stara wersja | v1 na vot.pl działa do publicznego wydania po etapie 3 |
| `.claude/` | commitowany do publicznego repo (bez `settings.local.json` i bez sekretów) |
| Konto | opcjonalne: aplikacja działa w trybie gościa (dane w przeglądarce); konto dodaje synchronizację, ustawienia, pulpit i profile aktywności |
| Logowanie | tylko „Zaloguj przez Google” i „Zaloguj przez GitHub”; pierwsze logowanie zakłada konto. Biblioteka do wyboru w etapie 5 (kandydat: Better Auth z adapterem Drizzle; moduły Passport dla Google/GitHub nieaktualizowane od lat). Jedna aplikacja OAuth na GitHubie wystarczy (do 10 adresów zwrotnych). Passkeys i hasło: na później |
| Firebase | usuwamy; własny backend na Node |
| Funkcje w zakresie | mapa interaktywna, klimat i archiwum, planer aktywności |
| Funkcja „hero” | klimat: „dziś na tle 30 lat”, odchylenia od normy, wykresy z archiwum (zmiana z mapy po weryfikacji: nad Polską brak satelity na żywo, radar zgrubny, brak kolorowych pól). Mapa jest drugą funkcją, z naciskiem na polskie warstwy (np. suwak czasu z temperaturą i opadami na 48 h; szczegóły w projekcie etapu 4) |
| Opis projektu | „pogoda i klimat z otwartych danych publicznych” (README, strona startowa), nie „aplikacja pogodowa” |
| Mapa: warstwy | znaczniki: miasta z temperaturą, ostrzeżenia IMGW, stacje GIOŚ, wodowskazy; zdjęcie satelitarne NASA GIBS (nad Polską tylko raz na dobę, VIIRS/MODIS) i opad satelitarny IMERG (ok. 6 h opóźnienia); radar RainViewer (przybliżenie maks. 7, tylko ostatnie 2 h, 100 zapytań/min z IP) po teście na żywo nad Polską |
| Nazwa miejsca po kliknięciu | własna tabela miejscowości z darmowej bazy GeoNames (najbliższe miejsce do punktu); Open-Meteo nie ma wyszukiwania odwrotnego, a Nominatim ma ostre zasady (1 zapytanie/s) |
| Klimat | „dziś na tle 30 lat” dla dowolnego miejsca: 30 okien 2-tygodniowych = koszt 30 wywołań (jedno długie zapytanie: 78–783); pełne archiwum od 1940 tylko dla stałej listy 20–30 miast, ok. 227 wywołań na miasto i zmienną dzienną, pobierane partiami przez ok. tydzień |
| Pulpit z kafelkami | w etapie 5 (razem z kontami); edycja układu na froncie (przeciąganie i klawiatura), układ zapisany na koncie lub w przeglądarce gościa |
| Projekt graficzny | Claude proponuje makiety (w przeglądarce), akceptacja przed kodem każdego widoku |
| Komponenty UI | własny design system na Reka UI (logika i dostępność) + Tailwind 4 |
| Język | PL/EN z przełącznikiem; domyślnie według języka przeglądarki, fallback EN (przekierowanie przy statycznym buildzie: prototyp w etapie 2); kod i README po angielsku |
| Front | tryb ciemny, dostępność WCAG 2.1 AA, przełącznik jednostek (°C/°F, km/h, m/s, mph) |
| Dostępność mapy | tekstowa lista znaczników jako alternatywa, wybór miejsca bez myszy (wyszukiwarka, lista), pauza animacji radaru |
| Backend | własne konta (OAuth), MySQL/MariaDB, jeden wspólny format danych z wielu API, dokumentacja API; kolejka zadań i dane na żywo dopiero, gdy potrzebuje ich konkretna funkcja |
| Cache | maksymalny cache na backendzie dla wszystkich zewnętrznych API, żeby nie przekroczyć limitów (strategia w „Ustaleniach technicznych”) |
| Budżet wywołań | licznik wywołań Open-Meteo w bazie (minuta, godzina, dzień, miesiąc); przed limitem API przestaje pytać źródło i oddaje dane z cache z godziną pobrania; awaryjnie prognozę pobiera przeglądarka prosto z Open-Meteo (limit na IP odwiedzającego, nie hostingu) |
| Źródła danych | strona „Źródła danych” i stopka z podpisem wszystkich źródeł (Open-Meteo CC BY 4.0 z CAMS, GeoNames, oba zdania IMGW, GIOŚ, OpenFreeMap/OpenMapTiles/OpenStreetMap, NASA GIBS, RainViewer) |
| Prywatność | polityka prywatności od wydania po etapie 3 (przeglądarka łączy się z zewnętrznymi serwisami, ciasteczko języka); przy kontach (etap 5) usunięcie konta i eksport danych |
| Jakość | TypeScript we froncie i backendzie ze wspólnymi typami, Vitest, Playwright, Storybook (`@nuxtjs/storybook`), DDEV, CI |

## Na później (zapisane, nie teraz)

- **Porównanie modeli i weryfikacja prognoz.** Backend codziennie zapisuje prognozy modeli (ECMWF, ICON, GFS) i porównuje je
  z pomiarami IMGW. Aplikacja pokazuje, który model najlepiej trafia w danym mieście.
- **Alerty.** Reguły użytkownika (np. „mróz jutro w Krakowie”, „ostrzeżenie IMGW dla powiatu”), sprawdzane cyklicznie,
  powiadomienia Web Push.
- **PWA.** Instalacja na telefonie, działanie offline.
- **Passkeys i logowanie hasłem.** Hasło bez e-maila wymaga kodów odzyskiwania konta.
- **Kolorowe pola na mapie** (temperatura, wiatr, np. animacja wiatru nad Polską): żadne darmowe API bez klucza ich nie daje,
  trzeba by je liczyć na backendzie z siatki Open-Meteo.
- **Zdjęcia satelitarne na żywo nad Europą**: NASA GIBS nie ma satelity geostacjonarnego nad Polską.
- Wszystko, co okaże się problematyczne albo bez dostępu (np. radar, jeśli test na żywo wypadnie słabo).

## Zasady projektu

- Bez kont w zewnętrznych usługach. Wyjątki: hosting cyber_Folks oraz klienci OAuth na własnych kontach Google i GitHub.
- API tylko bez klucza. Przestrzegamy limitów i warunków:
  - Open-Meteo: darmowe do użytku niekomercyjnego; mniej niż 600 wywołań/min, 5000/h, 10 000/dzień i 300 000/miesiąc
    (miesięczny jeszcze nieegzekwowany); limity liczone na IP, a na hostingu współdzielonym IP jest wspólne z innymi
    stronami. Koszt zapytania na lokalizację: `max(1, dni/14 × zmienne/10)`, zmienne mnożone przez liczbę modeli. Licencja CC BY 4.0.
  - IMGW: bez reklam (strona z reklamami to użytek komercyjny), dwa obowiązkowe zdania o źródle i przetworzeniu danych.
  - GIOŚ: tylko nowe API (v1), wyłącznie z backendu (CORS zablokowany), dane archiwalne i metadane 2 zapytania/min.
  - Dlatego maksymalny cache na backendzie i podpis źródeł w aplikacji.
- Co problematyczne albo bez dostępu, odkładamy na później zamiast obchodzić.
- Mniej funkcji, każda dopracowana do końca (testy, dostępność, oba języki, tryb ciemny).
- Każdy etap kończy się działającą aplikacją. Przed kodem każdego etapu powstaje krótki projekt i plan wdrożenia do akceptacji.

## Architektura

```
apps/web       Nuxt 4 (Vue 3.5, TypeScript)  ─┐   statyczne pliki serwowane przez LiteSpeed (hosting)
apps/api       NestJS (Node, TypeScript)     ─┼── packages/shared: typy i schematy walidacji
                                              │
               MySQL/MariaDB (Drizzle): dane, cache, tabela zadań
               cron systemowy → skrypty CLI API (odświeżanie danych, obsługa kolejki)
               ▲ Open-Meteo, IMGW, GIOŚ, GeoNames (tabela miejscowości), OpenFreeMap (podkład mapy),
                 NASA GIBS (zdjęcie dzienne, opad IMERG), RainViewer (radar, dodatek)
```

Lokalnie DDEV (`webserver_type: generic`, Node 24, `corepack_enable` dla pnpm, baza jak na produkcji), produkcja cyber_Folks.
Dane na żywo przez SSE, jeśli serwer WWW hostingu je przepuści; w przeciwnym razie odpytywanie co kilka minut.

## Ustalenia techniczne (decyzje Claude'a, do korekty)

- Adres API taki sam jak frontu (`/api` za proxy): proste ciasteczka sesji, brak CORS. Domena produkcyjna do ustalenia
  przed wydaniem po etapie 3, bo klienci OAuth (Google, GitHub) są do niej przypięci, a Google wymaga polityki prywatności na tej domenie.
- Konta Google i GitHub z tym samym e-mailem łączone tylko ręcznie w ustawieniach po zalogowaniu, nigdy automatycznie
  (ochrona przed przejęciem konta).
- Dodatki dla Polski: na stronie miejsca w etapie 2, jako warstwy mapy w etapie 4. Ostrzeżenia meteo IMGW są per powiat
  (kody TERYT), hydrologiczne per zlewnia i województwo. Powiat i zlewnię ustalamy z otwartych granic (GUGiK PRG: tylko
  SHP/GML, potrzebny skrypt konwersji i uproszczenia do GeoJSON), liczone w Node.
- Strategia cache (wzorzec cache-aside):
  - Klucz: współrzędne zaokrąglone do siatki modelu (prognoza ok. 0,1°, archiwum ERA5 0,25°), więc pobliskie miejsca dzielą jeden wpis.
  - Czas ważności według częstotliwości aktualizacji źródła: prognoza 1 h, warunki bieżące 15 min, jakość powietrza 1 h,
    ostrzeżenia IMGW 10–15 min, pomiary IMGW i GIOŚ 1 h, lista stacji GIOŚ 24 h, wyniki wyszukiwania miejsc 30 dni.
  - Dane historyczne (okna „30 lat”, archiwum) się nie zmieniają: zapisywane na stałe w tabelach, nie w cache.
  - Cache w tabeli bazy (przetrwa uśpienie i restart procesu na hostingu), opcjonalnie pamięć procesu dla najczęstszych kluczy.
  - Nieaktualne, ale jeszcze użyteczne dane oddawane od razu, odświeżanie w tle (stale-while-revalidate); przy błędzie źródła
    lub wyczerpanym budżecie: ostatnie dane z informacją, z której są godziny.
  - Jednoczesne zapytania o to samo miejsce dają jedno zapytanie do źródła (single-flight).
  - Cron odświeża z wyprzedzeniem popularne miejsca (np. miasta na mapie), więc użytkownicy trafiają w gotowe dane.
  - Nagłówki `Cache-Control`/`ETag` w odpowiedziach API; statyczne pliki frontu z hashem w nazwie i długim cache.
  - Implementacja (własny serwis na Drizzle albo `@nestjs/cache-manager` z magazynem w bazie): w projekcie etapu 1.
- Kolejka zadań: prosta tabela w bazie, obsługiwana skryptem z crona (`SELECT … FOR UPDATE SKIP LOCKED`). Wchodzi razem
  z pierwszą funkcją, która jej potrzebuje (odświeżanie ostrzeżeń IMGW, archiwum klimatu).

## Etapy

| # | Etap | Zawartość | Efekt |
|---|---|---|---|
| 0 | Fundamenty | wybór pakietu cyber_Folks z SSH; pytania do supportu (usypianie procesów, czy `nohup` jest tolerowany, limity RAM/CPU dla Node, SSE przez proxy, wersje Node, porty, `node_modules` jako symlink, darmowy SSL, silnik i wersja MySQL/MariaDB); branch, tag `v1`, commit `.claude/` (+ `settings.local.json` w `.gitignore`), monorepo, DDEV z bazą jak na produkcji, TypeScript 6, lint, testy, CI, pierwszy deploy szkieletu na cyber_Folks (SSH, docelowo z CI) | szkielet przechodzi CI i działa na cyber_Folks |
| 1 | Backend: rdzeń | szkielet API, klient Open-Meteo + geokodowanie, wspólny model danych, cache (strategia z „Ustaleń technicznych”), budżet wywołań z awaryjnym pobieraniem z przeglądarki, dokumentacja API, testy | API zwraca prognozę dla miejsca |
| 2 | Front: rdzeń | layout, komponenty i design tokens, tryb ciemny, PL/EN (prototyp przekierowania języka), przełącznik jednostek, wyszukiwarka z podpowiedziami, strona miejsca: teraz, godzinowo, 16 dni, wykresy, dodatki dla Polski (ostrzeżenia IMGW, GIOŚ, wodowskaz), strona „Źródła danych” i stopka | używalna aplikacja bez konta |
| 3 | Klimat | „dziś na tle 30 lat” dla każdego miejsca, odchylenia od normy, wykresy z archiwum od 1940 dla stałej listy miast (pobierane partiami przez ok. tydzień), kolejka zadań i cron; polityka prywatności | **wydanie publiczne** na cyber_Folks, koniec v1 na vot.pl |
| 4 | Mapa | test radaru na żywo nad Polską, MapLibre, znaczniki (miasta, ostrzeżenia IMGW, stacje GIOŚ, wodowskazy), prognoza po kliknięciu w punkt z nazwą miejsca (tabela GeoNames), dodatki: zdjęcie dzienne, radar; dostępność mapy | mapa z polskimi warstwami |
| 5 | Konta i pulpit | wybór biblioteki logowania, „Zaloguj przez Google” i „Zaloguj przez GitHub”, lista miejsc i ustawienia w bazie, przeniesienie danych gościa na konto, usunięcie konta i eksport danych, pulpit z kafelkami (układ zapisywany) | synchronizacja między urządzeniami, własny pulpit |
| 6 | Planer aktywności | ocena godzin dla aktywności liczona na backendzie (wstępnie: bieganie, rower, spacer, suszenie prania, fotografia, grill i ogród), profile użytkownika; szczegóły przy projekcie etapu | planer |
| 7 | Dopracowanie | audyt WCAG 2.1 AA, wydajność (Lighthouse), testy e2e, README do portfolio (zrzuty, architektura) | dopracowana wersja |

Szczegółowe plany etapów są w [plans/](plans/): każdy pisany przed startem etapu, etapy wdrażane po kolei, jeden po drugim.
Etap 0: [plans/2026-12-15-etap-0-fundamenty.md](plans/2026-12-15-etap-0-fundamenty.md).
Makiety ekranów (Start, Prognoza, Klimat, Mapa) zaakceptowane 2026-12-15: https://claude.ai/artifact/DUydnHSwC4VsaMcYJzQ6kp

Kolejność etapów (2026-12-15, po ocenie zewnętrznej i raporcie z przeglądu): klimat jako „hero” i wydanie publiczne po nim (etap 3), potem mapa, konta.
Wyniki weryfikacji założeń (2026-12-15) naniesione: brak PostgreSQL na hostingu, TypeScript 6, ograniczenia NASA GIBS i RainViewer,
reguła liczenia wywołań Open-Meteo, nazwa miejsca z GeoNames, wymagania IMGW i GIOŚ, prywatność i dostępność mapy.
