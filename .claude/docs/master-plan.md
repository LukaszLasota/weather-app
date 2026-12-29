# WeatherHub (Weather App 2.0): główny plan

Stan na 2026-12-16. Ten plik zastępuje wcześniejszy `refactor-plan.md` (refaktor obecnej aplikacji Vue + Firebase).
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
| Framework API | NestJS z Express (decyzja 2026-12-16: domyślna platforma, najwięcej przykładów, pasuje do logowania w etapie 5) |
| Baza danych | MariaDB 10.6 (hosting współdzielony cyber_Folks nie ma PostgreSQL; na serwerze 10.6.28, sprawdzone w A5). Serwer domyślnie ma utf8mb3, więc bazę zakładamy w utf8mb4, a połączenie ustawiamy jawnie na utf8mb4 (zadanie 9). Lokalnie w DDEV i w CI ta sama wersja. ORM Drizzle (sterownik `mysql2`) |
| Biblioteki | pnpm workspaces, Pinia, `@nuxtjs/i18n`, MapLibre GL, ECharts, Tailwind 4 (przez `@tailwindcss/vite`), Reka UI, Drizzle |
| Wersje | Nuxt 4 (stabilny; Nuxt 5 dopiero po wydaniu stabilnym), TypeScript 6.0.x w całym monorepo (vue-tsc i NestJS nie obsługują jeszcze TS 7), Node 24 (build Nuxta wymaga ≥ 24.15) |
| Repozytorium | obecne `weather-app`; stan v1 jako tag `v1`; każda zmiana na nowej gałęzi z `main`, merge przez pull request |
| Hosting | produkcja: istniejące konto Łukasza na hostingu współdzielonym cyber_Folks, bez zakupu (pakiet wp_UP_v2_0: 2 rdzenie, 2 GB RAM, 100 procesów, SSH, Node 24; sprawdzone w A5; CloudLinux, serwer WWW LiteSpeed, panel DirectAdmin). Konto dzieli zasoby z dwiema stronami WordPress: osobna baza i osobny użytkownik bazy dla WeatherHub, limit pamięci Node ok. 256 MB, API nie czyta plików wskazanych w zapytaniach; jeśli WordPress zacznie zwalniać albo któraś ze stron zostanie przejęta, API przenosimy na VPS (G11, G15). Lokalnie: DDEV w WSL |
| Adres | subdomena `weatherhub.<konto>.vot.pl` na darmowej domenie vot.pl konta, od etapu 0; bez nowej domeny (G14, A3). Certyfikat Let's Encrypt (auto_Keeper) od 2026-12-16. `vot.pl` nie jest na Public Suffix List, więc ciasteczka sesji i `state` OAuth z prefiksem `__Host-` (etap 5) |
| Wdrożenie | Nuxt budowany statycznie (`nuxt generate`, dynamiczne strony przez `200.html` i regułę w `.htaccess`). Na produkcji jeden proces Node: API NestJS w wariancie B, wybranym w zadaniu 9: proces w tle (`setsid`) i watchdog `ensure-api.sh` w cronie co 15 minut (martwy proces wraca do 15 min, zawieszony do 45 min; restart po śmierci procesu, po 3 kolejnych sprawdzeniach bez odpowiedzi i powyżej 256 MB RSS). Deploy z CI kluczem z wymuszoną komendą, potem `smoke.sh` i automatyczne wycofanie. Próba A5 potwierdziła Node 24, proxy (także SSE) i brak usypiania (30 min i 3 h bez ruchu); po pierwszym deployu API odpowiadało po 30 min bez ruchu, bez restartu (krok 5 zadania 9). Support cyber_Folks (2026-12-16) potwierdził, że stały proces jest dozwolony, a po restarcie lub migracji serwera trzeba go uruchomić ponownie (robi to cron). Wariant A (Passenger z panelu) niesprawdzony; ESM wymaga w nim pliku `app.cjs`. API nie zakłada, że działa bez przerwy: zadania cykliczne i kolejka (tabela zadań w bazie) uruchamiane systemowym cronem (zadanie maks. 60 min). Od 2026-12-25 API słucha na gnieździe uniksowym, a `/api` podaje mu mały przekaźnik w Node, który LiteSpeed uruchamia na naszym koncie (`docs/deployment.md`). SSR można włączyć później (np. na VPS) zmianą konfiguracji |
| Wydanie | publiczna wersja na cyber_Folks po etapie 3 (z modułem klimatycznym) to gotowe portfolio: README ze zrzutami, audyt WCAG 2.1 AA, Lighthouse, testy e2e i publiczny Storybook (`/storybook/`, link w README) (G1, G10). Kolejne funkcje dokładane na żywo |
| Stara wersja | v1 pod starym adresem na vot.pl (`project-overview.md`) działa do publicznego wydania po etapie 3 |
| `.claude/` | commitowany do publicznego repo (bez `settings.local.json` i bez sekretów) |
| Konto | opcjonalne: aplikacja działa w trybie gościa (dane w przeglądarce); konto dodaje synchronizację, ustawienia, pulpit i powiadomienia |
| Logowanie | „Zaloguj przez Google”, „Zaloguj przez GitHub” (pierwsze logowanie zakłada konto) albo e-mail i hasło z potwierdzeniem adresu (zmiana 2026-12-24, S9). Biblioteka: Better Auth z adapterem Drizzle. Jedna aplikacja OAuth na GitHubie wystarczy (do 10 adresów zwrotnych). Passkeys: na później |
| Firebase | usuwamy; własny backend na Node |
| Funkcje w zakresie | klimat i archiwum, mapa interaktywna, planer aktywności (etap 8) |
| Funkcja „hero” | klimat: „dziś na tle 30 lat”, odchylenia od normy, wykresy z archiwum (zmiana z mapy po weryfikacji: nad Polską brak satelity na żywo, radar zgrubny, brak kolorowych pól). Mapa jest drugą funkcją, z naciskiem na polskie warstwy (np. suwak czasu z temperaturą i opadami na 48 h; szczegóły w projekcie etapu 4) |
| Opis projektu | „pogoda i klimat z otwartych danych publicznych” (README, strona startowa), nie „aplikacja pogodowa” |
| Mapa: warstwy | znaczniki: miasta z temperaturą, ostrzeżenia IMGW, stacje GIOŚ, wodowskazy; radar RainViewer (przybliżenie maks. 7, tylko ostatnie 2 h, 100 zapytań/min z IP) tylko po udanym teście na żywo nad Polską. Zdjęcie NASA GIBS (nad Polską raz na dobę) i opad IMERG (ok. 6 h opóźnienia): na później (G8) |
| Nazwa miejsca po kliknięciu | własna tabela miejscowości z darmowej bazy GeoNames (najbliższe miejsce do punktu); Open-Meteo nie ma wyszukiwania odwrotnego, a Nominatim ma ostre zasady (1 zapytanie/s) |
| Klimat | „dziś na tle 30 lat” dla dowolnego miejsca: 30 okien 2-tygodniowych = koszt 30 wywołań (jedno długie zapytanie: 78–783); pełne archiwum od 1940 tylko dla stałej listy 20–30 miast, ok. 227 wywołań na miasto i zmienną dzienną, pobierane partiami przez ok. tydzień. W etapie 3 tylko „dziś na tle 30 lat” i odchylenia od normy; archiwum od 1940 w etapie 4 (G7) |
| Pulpit z kafelkami | w etapie 5 (razem z kontami); edycja układu na froncie (przeciąganie i klawiatura), układ zapisany na koncie lub w przeglądarce gościa |
| Projekt graficzny | Claude proponuje makiety (w przeglądarce), akceptacja przed kodem każdego widoku |
| Komponenty UI | własny design system na Reka UI (logika i dostępność) + Tailwind 4 |
| Język | PL/EN z przełącznikiem; domyślnie według języka przeglądarki, fallback EN (przekierowanie przy statycznym buildzie: prototyp w etapie 2); kod i README po angielsku |
| Front | tryb ciemny, dostępność WCAG 2.1 AA, przełącznik jednostek (°C/°F, km/h, m/s, mph) |
| Dostępność mapy | tekstowa lista znaczników jako alternatywa, wybór miejsca bez myszy (wyszukiwarka, lista), pauza animacji radaru |
| Backend | własne konta (OAuth), MySQL/MariaDB, jeden wspólny format danych z wielu API, dokumentacja API; kolejka zadań i dane na żywo dopiero, gdy potrzebuje ich konkretna funkcja |
| Cache | maksymalny cache na backendzie dla wszystkich zewnętrznych API, żeby nie przekroczyć limitów (strategia w „Ustaleniach technicznych”) |
| Budżet wywołań | licznik wywołań Open-Meteo w bazie (minuta, godzina, dzień, miesiąc); przed limitem API przestaje pytać źródło i oddaje dane z cache z godziną pobrania (awaryjne pobieranie przez przeglądarkę: na później, G4) |
| Źródła danych | strona „Źródła danych” i stopka z podpisem źródeł używanych w danym etapie, np. IMGW i GIOŚ dopiero od etapu 4 (Open-Meteo CC BY 4.0 z CAMS, GeoNames, oba zdania IMGW, GIOŚ, OpenFreeMap/OpenMapTiles/OpenStreetMap, RainViewer, jeśli radar wejdzie) |
| Prywatność | polityka prywatności od wydania po etapie 3 (przeglądarka łączy się z zewnętrznymi serwisami, ciasteczko języka); przy kontach (etap 5) usunięcie konta i eksport danych |
| Jakość | TypeScript we froncie i backendzie ze wspólnymi typami, Vitest, Playwright, Storybook (`@nuxtjs/storybook`, publiczny od wydania), DDEV, CI |

## Na później (zapisane, nie teraz)

- **Planer aktywności: ciąg dalszy.** (Bieganie, rower, spacer, pranie na dworze i grill ze stałymi progami to etap 8.)
  Fotografia (złota godzina), własne progi na koncie, powiadomienie o dobrej godzinie.
- **Awaryjne pobieranie prognozy przez przeglądarkę** prosto z Open-Meteo, gdy backend wyczerpie budżet wywołań
  (limit liczony wtedy na IP odwiedzającego). Wymaga drugiej kopii przeliczania danych we froncie (G4).
- **Porównanie modeli i weryfikacja prognoz.** Backend codziennie zapisuje prognozy modeli (ECMWF, ICON, GFS) i porównuje je
  z pomiarami IMGW. Aplikacja pokazuje, który model najlepiej trafia w danym mieście.
- **Alerty: ciąg dalszy.** (Ostrzeżenia IMGW i jutrzejsza pogoda o stałych progach weszły do `v2.8.0`.) Własne progi, jakość powietrza, ostrzeżenia hydrologiczne.
- **Passkeys.** (Hasło z potwierdzeniem adresu weszło do etapu 5a.)
- **Kolorowe pola na mapie** (temperatura, wiatr, np. animacja wiatru nad Polską): żadne darmowe API bez klucza ich nie daje,
  trzeba by je liczyć na backendzie z siatki Open-Meteo.
- **Zdjęcia satelitarne nad Polską**: NASA GIBS nie ma satelity geostacjonarnego nad Polską (tylko zdjęcie raz na dobę),
  a opad IMERG ma ok. 6 h opóźnienia (G8).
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
                 RainViewer (radar, warunkowo)
```

Lokalnie DDEV (`webserver_type: generic`, Node 24, `corepack_enable` dla pnpm, baza jak na produkcji), produkcja cyber_Folks.
Dane na żywo przez SSE: proxy LiteSpeed przepuszcza je bez buforowania (A5). Hosting ma według dokumentacji limit czasu HTTP 300 s (na tym koncie niesprawdzone), więc
klient wznawia połączenie; dopóki strumień dłuższy niż 5 min nie przejdzie testu, zostaje zapasowe odpytywanie co kilka minut.

## Ustalenia techniczne (decyzje Claude'a, do korekty)

- Adres API taki sam jak frontu (`/api` za proxy): proste ciasteczka sesji, brak CORS. Adres produkcyjny: subdomena
  na domenie vot.pl konta od etapu 0 (A3). Klienci OAuth (Google, GitHub) są do niej przypięci, a Google wymaga polityki prywatności pod tym adresem.
- Konta Google i GitHub z tym samym e-mailem łączone tylko ręcznie w ustawieniach po zalogowaniu, nigdy automatycznie
  (ochrona przed przejęciem konta).
- Dodatki dla Polski: na stronie miejsca i jako warstwy mapy, razem w etapie 4 (G5). Ostrzeżenia meteo IMGW są per powiat
  (kody TERYT), hydrologiczne per zlewnia i województwo. Powiat i zlewnię ustalamy z otwartych granic (GUGiK PRG: tylko
  SHP/GML, potrzebny skrypt konwersji i uproszczenia do GeoJSON), liczone w Node.
- Strategia cache (wzorzec cache-aside):
  - Klucz: współrzędne zaokrąglone do siatki modelu (prognoza ok. 0,1°, archiwum ERA5 0,25°), więc pobliskie miejsca dzielą jeden wpis.
  - Czas ważności według częstotliwości aktualizacji źródła: prognoza 1 h, warunki bieżące 15 min, jakość powietrza 6 h (wpis trzyma 48 godzin prognozy),
    ostrzeżenia i stany rzek IMGW 10 min w pamięci procesu, zbieranie pomiarów IMGW i GIOŚ co 1 h, lista stacji GIOŚ 24 h, wyniki wyszukiwania miejsc 30 dni.
  - Dane historyczne (okna „30 lat”, archiwum) się nie zmieniają: zapisywane na stałe w tabelach, nie w cache.
  - Cache w tabeli bazy (przetrwa uśpienie i restart procesu na hostingu), opcjonalnie pamięć procesu dla najczęstszych kluczy.
  - Nieaktualne, ale jeszcze użyteczne dane oddawane od razu, odświeżanie w tle (stale-while-revalidate); przy błędzie źródła
    lub wyczerpanym budżecie: ostatnie dane z informacją, z której są godziny.
  - Jednoczesne zapytania o to samo miejsce dają jedno zapytanie do źródła (single-flight).
  - Cron odświeża z wyprzedzeniem popularne miejsca (np. miasta na mapie), więc użytkownicy trafiają w gotowe dane.
  - Nagłówki `Cache-Control`/`ETag` w odpowiedziach API; statyczne pliki frontu z hashem w nazwie i długim cache.
  - Implementacja (etap 1): własny `CachedFetcher` nad interfejsem `CacheStore` z implementacją `DbCacheStore` (Drizzle), bez `@nestjs/cache-manager` i bez pamięci procesu (pomiar w etapie 1 nie pokazał potrzeby); Redis jako druga implementacja `CacheStore` dopiero przy wielu instancjach (README, „Scaling”).
- API nie ufa adresowi `127.0.0.1` ani nagłówkom `X-Forwarded-*` (służą tylko limitom): interfejs loopback na hostingu
  jest wspólny dla kont (A5), dlatego API słucha na gnieździe uniksowym. Ze względu na Public Suffix List zapytania zmieniające dane przechodzą tylko z `Sec-Fetch-Site: same-origin`
  albo z `Origin` równym dokładnie adresowi WeatherHub (etap 5).
- Kolejka zadań: prosta tabela w bazie, obsługiwana skryptem z crona (`SELECT … FOR UPDATE SKIP LOCKED`). W etapie 4
  nie była potrzebna (`HourlyCollector` w procesie API i nocny `climate-fill`); wejdzie z pierwszą funkcją, która jej potrzebuje.

## Etapy

| # | Etap | Zawartość | Efekt |
|---|---|---|---|
| 0 | Fundamenty | dostęp SSH do istniejącego konta cyber_Folks i próba na serwerze (pakiet i limity, wersje Node i bazy, ESM, proxy `/api`, SSE, czy proces przetrwa); do supportu tylko: czy stały proces Node jest dozwolony (i zakres portów) oraz co z nim po restarcie serwera; branch, tag `v1`, commit `.claude/` (+ `settings.local.json` w `.gitignore`), monorepo, DDEV z bazą jak na produkcji, TypeScript 6, lint, testy, CI, pierwszy deploy szkieletu na subdomenę (SSH, docelowo z CI) | szkielet przechodzi CI i działa na cyber_Folks |
| 1 | Backend: rdzeń | szkielet API, klient Open-Meteo + geokodowanie, wspólny model danych, cache (strategia z „Ustaleń technicznych”), budżet wywołań (przed limitem dane z cache z godziną pobrania), dokumentacja API, testy | API zwraca prognozę dla miejsca |
| 2 | Front: rdzeń | layout, komponenty i design tokens, tryb ciemny, PL/EN (prototyp przekierowania języka), przełącznik jednostek, wyszukiwarka z podpowiedziami, strona miejsca: teraz, godzinowo, 16 dni, wykresy, strona „Źródła danych” i stopka | używalna aplikacja bez konta |
| 3 | Klimat i wydanie | „dziś na tle 30 lat” dla każdego miejsca, odchylenia od normy; polityka prywatności; dopracowanie ścieżek z etapów 1–3: audyt WCAG 2.1 AA, Lighthouse, testy e2e (Playwright), publiczny Storybook, README do portfolio (zrzuty, architektura) | **wydanie publiczne** na cyber_Folks jako gotowe portfolio, koniec v1 pod starym adresem |
| 4a | Mapa | MapLibre na podkładzie OpenFreeMap, 18 miast wojewódzkich oraz Mielec, Dębica i Radomyśl Wielki z temperaturą i opadem od teraz do +48 h (suwak), prognoza po kliknięciu w punkt z nazwą miejsca (tabela GeoNames), tabela miast jako wersja tekstowa mapy | mapa pogody, wydanie `v2.1.0` |
| 4b | Dane z Polski | ostrzeżenia IMGW (powiat z granic PRG z GUGiK, tych samych co na mapie), jakość powietrza (model CAMS i stacje GIOŚ), wodowskazy: na stronie miejsca i jako warstwy mapy | polskie warstwy, wydanie `v2.2.0` |
| 4c | Archiwum klimatu | archiwum od 1940 dla stałej listy miast (pobierane partiami przez ok. tydzień), trend, rekordy i porównanie miast, cron | archiwum klimatu, wydanie `v2.3.0` |
| 5a | Konta | Better Auth; Google, GitHub, e-mail i hasło; zapisane miejsca i ustawienia na koncie, przeniesienie danych gościa, eksport danych i usunięcie konta ([plan](plans/2026-12-24-etap-5a-konta.md)) | synchronizacja między urządzeniami, wydanie `v2.4.0` |
| 5b | Pulpit | osobna strona z kafelkami (rodzaj danych i miejsce), kolejność i rozmiar zmieniane przeciąganiem albo klawiaturą, układ na koncie lub w przeglądarce gościa | własny pulpit, wydanie `v2.5.0` |
| 6 | Aplikacja i praca bez internetu | instalacja na telefonie i komputerze, ostatnio oglądane miejsca i pulpit bez sieci, z godziną danych ([plan](plans/2026-12-28-pwa.md)); planowane tu dopracowanie (audyt WCAG, Lighthouse, e2e, README) weszło do każdego z wydań od etapu 4a | aplikacja PWA, wydanie `v2.7.0` |
| 7 | Powiadomienia | ostrzeżenia IMGW dla wybranych miejsc i jutrzejsza pogoda (mróz, upał, wiatr, ulewa) raz dziennie około 18:00, dla osób z kontem ([plan](plans/2026-12-29-powiadomienia.md)) | powiadomienia na telefonie i komputerze, wydanie `v2.8.0` |
| 8 | Planer aktywności | ocena godzin dla biegania, roweru, spaceru, prania i grilla na 48 godzin, karta na prognozie i kafelek na pulpicie ([plan](plans/2026-12-29-planer.md)) | planer działa dla każdego miejsca, wydanie `v2.9.0` |

Szczegółowe plany etapów są w [plans/](plans/): każdy pisany przed startem etapu, etapy wdrażane po kolei, jeden po drugim.
Etap 0: [plans/2026-12-15-etap-0-fundamenty.md](plans/2026-12-15-etap-0-fundamenty.md).
Etap 1: [plans/2026-12-17-etap-1-backend-rdzen.md](plans/2026-12-17-etap-1-backend-rdzen.md) (zrobiony 2026-12-17: prognoza, wyszukiwanie, cache, budżet, limity, OpenAPI, logi JSON i `/api/status` na produkcji).
Etap 2: [plans/2026-12-18-etap-2-front-rdzen.md](plans/2026-12-18-etap-2-front-rdzen.md) (zrobiony 2026-12-20: wyszukiwarka, strona miejsca z wykresem i tabelą, moja lokalizacja z nazwą najbliższej miejscowości, zapisane miejsca, jednostki, motyw, PL/EN, strona źródeł danych).
Etap 4a: [plans/2026-12-21-etap-4a-mapa.md](plans/2026-12-21-etap-4a-mapa.md) (zrobiony 2026-12-23, wydanie `v2.1.0`; etap 4 podzielony na 4a, 4b i 4c po rozmowie 2026-12-21, przed 4b i 4c osobna rozmowa i plan; radar odłożony na później).
Etap 4b: [plans/2026-12-23-etap-4b-dane-z-polski.md](plans/2026-12-23-etap-4b-dane-z-polski.md) (zrobiony 2026-12-24, wydanie `v2.2.0`: ostrzeżenia IMGW, jakość powietrza, stany rzek, warstwy mapy).
Etap 4c: [plans/2026-12-23-etap-4c-archiwum-klimatu.md](plans/2026-12-23-etap-4c-archiwum-klimatu.md) (zrobiony 2026-12-24, wydanie `v2.3.0`: archiwum od 1940 z trendem i rekordami, porównanie dwóch miast; dane 21 miast dociągają się nocami, ok. trzech na noc).
Etap 5a: [plans/2026-12-24-etap-5a-konta.md](plans/2026-12-24-etap-5a-konta.md) (zrobiony 2026-12-25, wydanie `v2.4.0`: Google, GitHub i hasło, synchronizacja miejsc i ustawień, pobranie danych i usunięcie konta; API na prywatnym gnieździe zamiast portu). Wydanie `v2.4.1`: mocniejsze hasła i skróty, nagłówek CSP, przegląd według OWASP ASVS ([docs/security.md](../../docs/security.md)). Wydanie `v2.4.2`: hasła z wycieków, pułapka na boty, ostrożniejsze paczki, ochrona repo na GitHubie.
Etap 5b: [plans/2026-12-25-etap-5b-pulpit.md](plans/2026-12-25-etap-5b-pulpit.md) (zrobiony 2026-12-28, wydanie `v2.5.0`: osiem rodzajów kafelków z wybranym miejscem, układanie myszą, palcem i klawiaturą, układ w przeglądarce gościa albo na koncie; plan i makiety zaakceptowane 2026-12-28).
Po etapie 5: [plans/2026-12-28-lista-urzadzen.md](plans/2026-12-28-lista-urzadzen.md) (wydanie `v2.6.0`: lista zalogowanych urządzeń na stronie konta, z ogólną nazwą przeglądarki i wylogowaniem każdego z osobna).
Etap 6: [plans/2026-12-28-pwa.md](plans/2026-12-28-pwa.md) (wydanie `v2.7.0`: instalacja, strona i dane bez internetu, wyłącznik service workera).
Etap 7: [plans/2026-12-29-powiadomienia.md](plans/2026-12-29-powiadomienia.md) (wydanie `v2.8.0`: ostrzeżenia IMGW, jutrzejsza pogoda, ustawienia na koncie, powiadomienia także po długiej nieobecności).
Etap 8: [plans/2026-12-29-planer.md](plans/2026-12-29-planer.md) (wydanie `v2.9.0`: strona planera, karta na prognozie, kafelek na pulpicie).
Etap 3: [plans/2026-12-20-etap-3-klimat-wydanie.md](plans/2026-12-20-etap-3-klimat-wydanie.md) (zrobiony 2026-12-21, wydanie `v2.0.0`; plan po rozmowie 2026-12-20: norma ERA5 per oczko z pulą 4000 wywołań dziennie, zapas NASA POWER, nocne wypełnianie oczek polskich miast).
Makiety ekranów (Start, Prognoza, Klimat, Mapa) zaakceptowane 2026-12-15: https://claude.ai/artifact/DUydnHSwC4VsaMcYJzQ6kp

Kolejność etapów (2026-12-15, po ocenie zewnętrznej i raporcie z przeglądu): klimat jako „hero” i wydanie publiczne po nim (etap 3), potem mapa, konta.
Wyniki weryfikacji założeń (2026-12-15) naniesione: brak PostgreSQL na hostingu, TypeScript 6, ograniczenia NASA GIBS i RainViewer,
reguła liczenia wywołań Open-Meteo, nazwa miejsca z GeoNames, wymagania IMGW i GIOŚ, prywatność i dostępność mapy.

Przegląd planu (grilling, 2026-12-15): wydanie po etapie 3 jako gotowe portfolio, planer na później, dodatki dla Polski
i archiwum klimatu w etapie 4, istniejące konto cyber_Folks zamiast zakupu, subdomena. Szczegóły: [open-questions.md](open-questions.md), sekcja G.
