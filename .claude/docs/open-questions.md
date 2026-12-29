# Otwarte pytania

Stan na 2026-12-16. Omawiamy je po kolei, jedno na raz. Po odpowiedzi status zmienia się na „ustalone”,
a decyzja trafia do tabeli w [master-plan.md](master-plan.md). Kolejność: najpierw pytania, od których zależy najwięcej.

| # | Pytanie | Status |
|---|---|---|
| 1 | Architektura | ustalone: B |
| 2 | Framework backendu | ustalone: NestJS |
| 3 | Repozytorium | ustalone: A |
| 4 | Czy aplikacja działa bez logowania | ustalone: A |
| 5 | Zasięg: świat czy Polska | ustalone: A |
| 6 | Funkcja „hero”, pulpit z kafelkami, jednostki | ustalone: 6a klimat (zmienione, P1), 6b tak (z kontami, etap 5), 6c tak (etap 2) |
| 7 | Komponenty UI | ustalone: A |
| 8 | Projekt graficzny | ustalone: B |
| 9 | Język domyślny | ustalone: wg przeglądarki, fallback EN |
| 10 | Aktywności w planerze | ustalone: pięć aktywności, etap 8 |
| 11 | ORM | ustalone: Drizzle |
| 12 | Metoda logowania | zmienione (E2, potem S9): Google, GitHub, e-mail i hasło |
| 13 | Hosting | ustalone: istniejące konto cyber_Folks (wspólne z dwiema stronami WordPress, G11, A5), lokalnie DDEV |
| 14 | `.claude/` w publicznym repo | ustalone: commitujemy |
| 15 | Nazwa aplikacji | ustalone: WeatherHub |
| 16 | Stara wersja na vot.pl | ustalone: zostaje do wydania nowej (po E3: po etapie 3) |

---

## 1. Architektura

- **A. Nuxt 4 sam w sobie.** Backend w trasach serwerowych Nuxta. Jedna aplikacja i najprostszy deploy, ale backend
  jest słabiej widoczny jako osobna umiejętność, a kolejki i długie zadania są trudniejsze.
- **B. Nuxt 4 + osobne API w Node**, w jednym repo ze wspólnymi typami. Wyraźnie pokazuje fullstack, front i backend
  są niezależne. Więcej konfiguracji i dwa serwisy do hostowania.
- **C. Vue SPA (Vite) + osobne API.** Bez SSR i bez Nuxta, czyli mniej nauki, ale też mniej do pokazania na froncie.

Rekomendacja: **B**.

**Ustalone (2026-12-15): B.** Nuxt 4 + osobne API w Node, w jednym repo ze wspólnymi typami.

## 2. Framework backendu (dotyczy B i C)

- **NestJS:** moduły, wstrzykiwanie zależności, guardy, dokumentacja API, harmonogram zadań i kolejki z gotowych modułów.
  Najpopularniejszy framework do większych aplikacji w Node. Ciężki, dużo dekoratorów.
- **Fastify:** szybki i lekki, dobre pluginy. Strukturę aplikacji trzeba zaprojektować samemu.
- **Hono:** nowoczesny, bardzo lekki, działa też na edge. Mniejszy ekosystem.

Rekomendacja: **NestJS**. Przy nacisku na front daje uporządkowaną architekturę backendu małym kosztem, bo dużo jest gotowe.

**Ustalone (2026-12-15): NestJS.**

## 3. Repozytorium

- **A.** To samo repo, nowy branch. Stara wersja zostaje w historii i jako tag `v1`.
- **B.** Nowe repo.

Rekomendacja: **A**, bo historia pokazuje rozwój projektu.

**Ustalone (2026-12-15): A.** Obecne repo `weather-app`, nowy branch, stara wersja jako tag `v1`.

## 4. Czy aplikacja działa bez logowania

- **A.** Tak, tryb gościa z miejscami zapisanymi w przeglądarce. Konto dodaje synchronizację, ustawienia i profile aktywności.
- **B.** Logowanie wymagane, jak teraz.

Rekomendacja: **A**. Rekruter od razu zobaczy aplikację, bez rejestracji.

**Ustalone (2026-12-15): A.** Tryb gościa (dane w przeglądarce); konto dodaje synchronizację, ustawienia i profile aktywności.

## 5. Zasięg

- **A.** Cały świat (Open-Meteo), a dla miejsc w Polsce dodatki: ostrzeżenia IMGW, stany rzek, stacje GIOŚ.
- **B.** Tylko Polska.
- **C.** Tylko świat, bez polskich źródeł.

Rekomendacja: **A**.

**Ustalone (2026-12-15): A.** Cały świat (Open-Meteo) + dodatki dla Polski: ostrzeżenia IMGW, stany rzek, stacje GIOŚ.

## 6. Funkcja „hero”, pulpit z kafelkami, jednostki

- **6a.** Która funkcja ma robić pierwsze wrażenie: mapa, klimat czy planer? Rekomendacja: **mapa**, bo jest najbardziej
  efektowna i najmocniej pokazuje front. Od tego zależy kolejność etapów 4–6.
  **Ustalone (2026-12-15): mapa.** Kolejność etapów: 4 mapa, 5 klimat, 6 planer.
  **Zmienione (P1, 2026-12-15): klimat.** Nowa kolejność: 3 klimat (wydanie), 4 mapa, 5 konta i pulpit, 6 planer (po G3: planer na później).
- **6b.** Pulpit z kafelkami do przeciągania: w zakresie czy nie? Rekomendacja: **tak, po etapie 3**, z układem zapisanym na koncie.
  **Ustalone (2026-12-15): tak, razem z kontami (obecnie etap 5).** Układ edytowany na froncie (tryb „Edytuj układ”, przeciąganie + obsługa
  klawiaturą); backend tylko zapisuje układ na koncie, gość ma go w przeglądarce. Bez osobnego panelu.
- **6c.** Przełącznik °C/°F i jednostek wiatru? Rekomendacja: **tak**, w etapie 2, bo jest tani.
  **Ustalone (2026-12-15): tak, w etapie 2** (°C/°F, km/h, m/s, mph).

## 7. Komponenty UI

- **A.** Własne komponenty na Reka UI (bezstylowe, z dostępnością) + Tailwind. Więcej pracy, ale mocno pokazuje front i design system.
- **B.** Nuxt UI, czyli gotowe komponenty. Szybciej, mniej własnej pracy do pokazania.

Rekomendacja: **A**, przy nacisku na front.

**Ustalone (2026-12-15): A.** Własny design system na Reka UI + Tailwind 4.

## 8. Projekt graficzny

- **A.** Masz albo zrobisz projekt w Figmie.
- **B.** Ja proponuję wygląd: makiety do akceptacji przed kodem.
- **C.** Wzorujemy się na konkretnej aplikacji (na jakiej?).

Rekomendacja: **B**.

**Ustalone (2026-12-15): B.** Claude proponuje makiety, akceptacja przed kodem każdego widoku.

## 9. Język domyślny

PL czy EN jako domyślny (drugi jako przełącznik)? Rekomendacja: **według języka przeglądarki, a gdy brak, EN**,
bo portfolio mogą czytać też rekruterzy z zagranicy. Kod i README po angielsku.

**Ustalone (2026-12-15):** według języka przeglądarki, fallback EN. Kod i README po angielsku.

## 10. Aktywności w planerze

Propozycja na start: bieganie, rower, spacer, suszenie prania, fotografia (złota godzina), grill i ogród.
Zalogowani mogą tworzyć własne profile z progami temperatury, wiatru i opadów. Coś dodać albo usunąć?

**Wstępnie (2026-12-15):** lista z propozycji wchodzi do planu, szczegóły dopracujemy przy projekcie etapu 6. Niski priorytet.
**Zmienione (G3, 2026-12-15):** planer zdjęty z etapów, zapisany w „Na później” w master-plan.md razem z listą aktywności.
**Ustalone (2026-12-29):** etap 8: bieganie, rower, spacer, pranie na dworze i grill, ze stałymi progami, liczone w przeglądarce ([plan](plans/2026-12-29-planer.md)).

## 11. ORM

- **Drizzle:** schemat pisany w TypeScript, blisko SQL, lekki.
- **Prisma:** najpopularniejszy, wygodny, schemat w osobnym języku.

Rekomendacja: **Drizzle**. Schemat w TS dobrze pasuje do wspólnych typów w monorepo i pokazuje znajomość SQL.

**Ustalone (2026-12-15): Drizzle.**

## 12. Metoda logowania

- **A.** Passkeys, a jako alternatywa hasło, bez weryfikacji e-mail (wysyłka maili wymaga zewnętrznej usługi).
- **B.** Tylko passkeys.
- **C.** Dodatkowo logowanie przez GitHub. Wymaga zarejestrowania aplikacji OAuth na GitHubie; konto już masz.

Rekomendacja: **A**, a C ewentualnie później.

**Ustalone (2026-12-15): A + C.** Passkeys + hasło (bez weryfikacji e-mail) + logowanie przez GitHub.
**Zmienione po ocenie zewnętrznej (E2): tylko Google + GitHub; passkeys i hasło na później.**
Logowanie przez Google: **tak** (klient OAuth w Google Cloud Console na koncie Google; darmowe). Pierwsze logowanie
przez Google lub GitHub od razu zakłada konto, bez osobnej rejestracji. Łączenie kont z tym samym e-mailem: tylko ręcznie w ustawieniach (master-plan.md, „Ustalenia techniczne”).

## 13. Hosting

Backend i bazę trzeba gdzieś uruchomić publicznie. (Nieaktualne: „do etapu 7 lokalnie w Dockerze”; po E3 pierwszy deploy w etapie 0, wydanie po etapie 3.)

- **A.** Własny VPS (płatny, od kilkunastu zł miesięcznie). Ten sam Docker Compose co lokalnie, pełna kontrola, jedno konto u dostawcy.
- **B.** Darmowe plany usług z logowaniem przez GitHub (np. Render, Neon). Bez opłat, ale z limitami, np. usypianiem serwisu przy braku ruchu.
- **C.** vot.pl, jeśli obsługuje Node i Postgres. Do sprawdzenia.

Rekomendacja: **A**. Deploy na VPS z CI to dodatkowy punkt w portfolio.

**Ustalone (2026-12-15):** produkcja na zwykłym hostingu współdzielonym **cyber_Folks** (Node.js przez SSH + proxy w
`.htaccess`; PostgreSQL: **nieprawda**, hosting współdzielony ma tylko MySQL, patrz V1). Lokalnie **DDEV** w WSL (v1.25.6 już zainstalowany): `webserver_type: generic`,
Node 24, Nuxt i NestJS jako `web_extra_daemons`, baza jak na produkcji (MySQL/MariaDB, po V1).
Do sprawdzenia w etapie 0 (wpływa na architekturę): czy pakiet ma Redis, limity pamięci i procesów (dwie aplikacje
Node naraz), wersje Node i PostgreSQL, liczba baz Postgres. Bez Redisa kolejka i cache idą na Postgres (pg-boss).
Aktualizacja po R1: Redis niepotrzebny, na produkcji tylko jeden proces Node. Po V1: baza MySQL/MariaDB, kolejka jako tabela zadań.
Aktualizacja po G11: istniejące konto Łukasza (pakiet RUN!, wspólne ze stroną WordPress), bez zakupu i bez VPS.
Aktualizacja po A5 (2026-12-16): pakiet to wp_UP_v2_0 (2 rdzenie, 2 GB RAM), a na koncie są dwie strony WordPress; szczegóły w sekcji „Próba na serwerze”.

## 14. `.claude/` w publicznym repo

- **A.** Commitujemy: widać dokumentację, plan i pracę z AI.
- **B.** Dodajemy do `.gitignore`: zostaje tylko lokalnie.

Rekomendacja: **A**, ale to Twoja decyzja.

**Ustalone (2026-12-15): A.** `.claude/` w repo; `.claude/settings.local.json` do `.gitignore`. Nigdy żadnych sekretów w `.claude/`.

## 15. Nazwa aplikacji

Zostaje „Weather App” czy własna nazwa (logo, ewentualnie domena)? Rekomendacja: **własna krótka nazwa**, łatwiej ją zapamiętać.

**Ustalone (2026-12-15): WeatherHub.** Nazwa repo `weather-app` zostaje (zmiana repo: osobna decyzja, gdyby była potrzebna).

## 16. Stara wersja na vot.pl

Zostaje online do czasu wydania nowej? Rekomendacja: **tak**.

**Ustalone (2026-12-15): tak.** v1 na vot.pl działa do wydania WeatherHub na cyber_Folks.

---

# Pytania z recenzji planu (2026-12-15)

| # | Pytanie | Status |
|---|---|---|
| R1 | Co, jeśli cyber_Folks nie uciągnie całości | ustalone: statyczny Nuxt + jeden proces NestJS |
| R2 | Klimat: dowolne miejsce czy lista miast | ustalone: hybryda + maksymalny cache |
| R3 | Warstwy mapy | ustalone: to, co problematyczne, na później |
| R4 | Biblioteki z planu | ustalone: akceptacja |
| R5 | Strategia gałęzi | ustalone: każda zmiana na nowej gałęzi, merge przez PR |

## R1. Co, jeśli cyber_Folks nie uciągnie całości

Plan zakładał dwa stałe procesy Node (Nuxt SSR + NestJS) i dane na żywo przez proxy w `.htaccess`, a pierwszy deploy
dopiero w etapie 7. Propozycja: Nuxt budowany statycznie (strony publiczne wygenerowane z góry, reszta po stronie
przeglądarki) i serwowany przez Apache; jedyny proces Node to API NestJS; zadania cykliczne w tym samym procesie;
bez Redisa (cache i kolejka w Postgresie); dane na żywo przez SSE, a jeśli proxy go nie przepuści, odpytywanie co kilka
minut. Szkielet na cyber_Folks już w etapie 0–1 (potrzebny dostęp SSH).

**Ustalone (2026-12-15):** propozycja przyjęta (lekko, tylko oficjalnie wspierane mechanizmy Nuxt i NestJS).
Korekty późniejsze: zadania cykliczne przez systemowy cron, nie w procesie (ocena zewnętrzna); cache i kolejka w MySQL/MariaDB, nie w Postgresie (V1).

## R2. Klimat

**Ustalone:** „dziś na tle 30 lat” dla dowolnego miejsca (okno 2 tygodni z każdego roku, ok. 30 wywołań, cache);
pełne archiwum od 1940 tylko dla stałej listy 20–30 miast, uzupełniane w tle. Maksymalny cache, żeby nie przekroczyć limitów.

## R3. Warstwy mapy

**Ustalone:** wszystko, co problematyczne albo bez dostępu, idzie na później. Teraz: satelita (NASA GIBS), znaczniki
(miasta, ostrzeżenia IMGW, stacje GIOŚ, wodowskazy), radar RainViewer tylko jeśli jego warunki pozwalają na publiczne
portfolio (sprawdzić przy projekcie etapu 4). Kolorowe pola temperatury i wiatru: na później.

## R4. Biblioteki

**Ustalone:** pnpm workspaces, Pinia, `@nuxtjs/i18n`, MapLibre GL, ECharts.

## R5. Gałęzie

**Ustalone:** stan v1 jako tag `v1`; każda zmiana na nowej gałęzi z `main`, merge przez pull request.

---

# Ocena zewnętrzna planu (2026-12-15)

Przyjęte poprawki (sprawdzone): zadania cykliczne przez systemowy cron, bo hosting może usypiać proces Node; lista pytań
do supportu cyber_Folks w etapie 0; radar RainViewer okrojony od 2026 (przybliżenie maks. 7, tylko przeszłość), więc nie jest
podstawą „hero”; pełne limity Open-Meteo (600/min, 5000/h, 10 000/dzień) i atrybucja CC BY 4.0; tylko nowe API GIOŚ;
regulamin IMGW wymaga podania źródła, stąd strona „Źródła danych”.
Odrzucone: „dziś na tle 30 lat jednym zapytaniem” (może zużyć więcej limitu, rozstrzygnie dokumentacja w etapie 3);
linki `vscode-remote` w dokumentach (w plikach ich nie ma).

| # | Pytanie | Status |
|---|---|---|
| E1 | Mapa przed kontami | ustalone: tak (wtedy: 3 mapa, 4 konta i pulpit; po P1: 3 klimat, 4 mapa, 5 konta i pulpit) |
| E2 | Mniej metod logowania | zmienione (S9, 2026-12-24): Google, GitHub oraz e-mail i hasło; passkeys na później |
| E3 | Wcześniejsze wydanie | ustalone: wydanie publiczne po etapie 3, potem funkcje dokładane na żywo |

---

# Weryfikacja założeń (2026-12-15)

Pełny raport: weryfikacja założeń na modelu Fable (źródła przy każdym punkcie). Najważniejsze zmiany naniesione na plan:
TypeScript 6 zamiast 7, NASA GIBS nad Polską tylko zdjęcie dzienne, radar RainViewer okrojony, reguła liczenia wywołań
Open-Meteo, nazwa miejsca z tabeli GeoNames, IMGW (ostrzeżenia hydro per zlewnia, bez reklam), GIOŚ tylko z backendu,
polityka prywatności od wydania, wymagania dostępności mapy, `@tailwindcss/vite`, `200.html` dla stron dynamicznych.

| # | Pytanie | Status |
|---|---|---|
| V1 | Hosting współdzielony cyber_Folks nie ma PostgreSQL | ustalone: MySQL/MariaDB (produkcja i DDEV), kolejka jako tabela zadań |

# Raport z przeglądu planu i skilli (PDF, 2026-12-15)

| # | Pytanie | Status |
|---|---|---|
| P1 | „Hero”: klimat zamiast mapy, wydanie po module klimatycznym | ustalone: tak; opis projektu „pogoda i klimat z otwartych danych publicznych” |
| P2 | Skille zewnętrzne (Vue, Pinia, testy Vue, Reka UI, nuxt-i18n, Drizzle, dostępność) + serwer MCP Nuxta | ustalone: zainstalowane w zadaniu 2 etapu 0 (PR #3): 7 skilli + serwer MCP Nuxta; `drizzle-orm` pominięty, bo pisany pod PostgreSQL; bez antfu i skilla Nuxt 5; NestJS przycięty |

# Przegląd planu (grilling, 2026-12-15)

Przepytanie z planu skillem `grilling`. Fakty o hostingu zebrał agent z dokumentacji cyber_Folks (lista niżej).

| # | Pytanie | Status |
|---|---|---|
| G1 | Kiedy portfolio jest gotowe | ustalone: po etapie 3; README, audyt WCAG, Lighthouse i testy e2e przeniesione do etapu 3 |
| G2 | Hosting dopiero po odpowiedziach supportu | nieaktualne po G11 (konto już jest, nic nie kupujemy) |
| G3 | Planer aktywności | wrócił jako etap 8 (2026-12-29) |
| G4 | Awaryjne pobieranie prognozy przez przeglądarkę | ustalone: na później; zostaje licznik wywołań i dane z cache z godziną pobrania |
| G5 | Dodatki dla Polski w etapie 2 | ustalone: przeniesione do etapu 4, razem z mapą |
| G6 | Rundy review w PR | ustalone: od 2026-12-23 stałym recenzentem jest CodeRabbit, a DeepSeek rusza tylko ręcznie, przy dużych lub ryzykownych zmianach (koszt API); po „approve” poprawiamy tylko realne błędy, resztę kwitujemy jedną odpowiedzią bez pusha; niezależne review agentem Fable przy każdej zmianie przed pushem, z `effort: xhigh` (od 2026-12-23, wcześniej `medium`; samo review od 2026-12-16; wcześniej tylko przy PR-ach o bezpieczeństwie, danych i deployu) |
| G7 | Archiwum klimatu od 1940 | ustalone: etap 4, razem z kolejką zadań i cronem; w etapie 3 „dziś na tle 30 lat” i odchylenia od normy |
| G8 | Zakres mapy | ustalone: NASA GIBS i IMERG na później; radar tylko po udanym teście nad Polską |
| G9 | Kolejność reszty etapu 0 | ustalone: teraz zadanie 6 (Nuxt), zadania 7–9 po próbie na serwerze (A5) |
| G10 | Publiczny Storybook | ustalone: od wydania po etapie 3, pod `/storybook/`, link w README |
| G11 | VPS czy hosting współdzielony | ustalone: istniejące konto Łukasza na cyber_Folks (pakiet RUN!, wspólne ze stroną WordPress; po A5: wp_UP_v2_0 i dwie strony WordPress), bez VPS |
| G12 | Domena razem z hostingiem | nieaktualne po G11, zastąpione przez G14 |
| G13 | Dostęp SSH dla Claude'a | ustalone: logowanie kluczem; Claude sam sprawdza fakty na serwerze (A5), do supportu tylko 2 pytania |
| G14 | Adres | ustalone: subdomena darmowej domeny vot.pl konta, `weatherhub.<konto>.vot.pl` (A3) |
| G15 | Współdzielenie z WordPressem | ustalone: osobna baza i osobny użytkownik bazy, limit pamięci Node ok. 256 MB, API nie czyta plików wskazanych w zapytaniach; gdy WordPress zwalnia, API na VPS |

**G15, bezpieczeństwo (dopisane po review PR #9):** WeatherHub i strony WordPress działają jako ten sam użytkownik systemu, więc uprawnienia
plików ich nie rozdzielają: przejęcie WordPressa przez wtyczkę daje dostęp do `.env` API, a dziura w API do `wp-config.php`.
Ryzyko przyjęte, z ograniczeniami: `.env` poza katalogiem publicznym, w nim tylko sekrety WeatherHub, użytkownik bazy
WeatherHub z prawami tylko do własnej bazy. Hasła (`~/private/connection-details.txt`) i prywatny klucz SSH zostają na
komputerze Łukasza, na serwer trafia tylko klucz publiczny. Przejęcie którejś ze stron to, obok spowolnienia, drugi powód
przeniesienia API na VPS. Do ponownej oceny przed etapem 5, gdy w `.env` dojdą sekrety klientów OAuth, razem ze wspólnym interfejsem loopback (A5).

## Fakty o cyber_Folks z dokumentacji (2026-12-15)

- Node.js we wszystkich pakietach, SSH od RUN! wzwyż (START! bez SSH). Konto Łukasza ma inny pakiet (A5). RUN!: 1,5 rdzenia, 1 GB RAM, 20 procesów;
  SPRINT!: 2 rdzenie, 2 GB RAM. Wszystkie: I/O 10 MB/s, limit czasu HTTP 300 s ([parametry](https://cyberfolks.pl/parametry-techniczne/)).
- Node: moduł „Aplikacje Node.js” w DirectAdmin (Passenger) albo `nohup` przez SSH z proxy `RewriteRule … [P,L]`
  w `.htaccess`; instalacja własnego Node 24 w katalogu domowym jest opisana. Przykłady w CommonJS, o ESM nic. Artykuł
  podaje dwa różne zakresy portów: 35100–35599 i 54xxx ([artykuł](https://cyberfolks.pl/pomoc/uruchomienie-aplikacji-node-js-na-usludze-hostingowej/)).
- Baza: w specyfikacji tylko „MySQL”, bez wersji; PostgreSQL tylko na VPS.
- Cron co minutę, zadanie maks. 60 min. Let's Encrypt na DirectAdmin tylko z płatnym dodatkiem auto_Keeper.
- Nic o usypianiu procesów ani o SSE: sprawdzamy na serwerze (A5).
- Najtańszy VPS (vroot_START!): 1 vCPU, 2 GB RAM, ok. 603 zł brutto rocznie; plan awaryjny dla API.

---

# Próba na serwerze (A5, 2026-12-16)

Claude przez SSH (klucz). Poza katalogiem próby i regułą proxy w katalogu subdomeny WeatherHub tylko odczyt; pliki,
bazy i ustawienia WordPressa nietknięte. Host, login, port SSH, ścieżki w katalogu konta i prawdziwy adres subdomeny są w notatkach lokalnych, nie w repo.

| # | Pytanie | Status |
|---|---|---|
| A1 | Dostęp SSH | ustalone: logowanie kluczem działa |
| A2 | Pytania do supportu | ustalone (czat z supportem, 2026-12-16): stały proces Node w tle jest dozwolony w limitach pakietu (CPU, RAM, liczba procesów); porty 35100–35599 właściwe, ale nierezerwowane, wspólne dla kont na serwerze; po restarcie lub migracji serwera proces trzeba uruchomić ponownie, cron jest do tego dobry; cron co minutę działa, ale go nie zalecają (decyzja: watchdog co 15 minut, więc martwy proces wraca do 15 min, zawieszony do 45 min), z `flock` przeciw dublowaniu; zadanie cron maks. 60 min; brak stałych limitów połączeń wychodzących; kopie baz codziennie w nocy, rotacja 4x4 (4 ostatnie dni i po jednej z 4 ostatnich tygodni, maks. 28 dni wstecz), przywracanie samodzielnie w panelu (wg supportu, jeszcze niesprawdzone) |
| A3 | Adres i certyfikat | ustalone: subdomena `weatherhub.<konto>.vot.pl` (darmowa domena vot.pl przypisana do konta, własna strefa DNS w panelu); Let's Encrypt przez auto_Keeper (aktywny na koncie, bez dopłaty), certyfikat wydany 2026-12-16 |
| A5 | Próba na serwerze | ustalone: fakty niżej; w zadaniu 9 wybrany wariant B (proces w tle z watchdogiem w cronie) |

## Fakty z serwera

- Pakiet **wp_UP_v2_0**, nie RUN!, jak zakładał plan. Limity LVE: CPU 200% (2 rdzenie), RAM 2 GB, 100 procesów,
  20 procesów wejściowych, I/O 40 MB/s, 4096 IOPS, dysk 5 GB, bazy bez limitu. Na koncie są dwie strony WordPress
  (nie jedna) i darmowa domena vot.pl.
- CloudLinux (LVE, CageFS), serwer WWW LiteSpeed, panel DirectAdmin. Node w `/opt/alt/alt-nodejs*`, w tym Node 24
  (24.24.0); `node`, `npm` i `pnpm` nie ma w `PATH`. Dostępne git, rsync, screen, tmux i nohup.
- Selektor Node CloudLinux (`cloudlinux-selector`, z niego korzysta moduł „Aplikacje Node.js” w panelu) ma włączone
  wersje 12–24, w tym 24.24.0, i aktywnego Passengera. Informacja asystenta AI cyber_Folks o Node najwyżej 20.14
  była błędna.
- Baza: **MariaDB 10.6.28** (DDEV i CI używają tej samej wersji). Serwer domyślnie używa utf8mb3, więc bazę
  WeatherHub trzeba założyć w utf8mb4 i to sprawdzić, a połączenie ustawić jawnie na utf8mb4. Zrobione w zadaniu 9:
  baza w `utf8mb4_general_ci`, pula łączy się przez socket i ustawia to samo collation.
- Porty dla własnych procesów: 35100–35599 (według asystenta AI cyber_Folks).
- Nowa subdomena przez ok. godzinę nie dostaje certyfikatu („No domains pointing to this server”), bo resolwery
  serwera pamiętają wcześniejszą odpowiedź NXDOMAIN. Wystarczy odczekać.

## Wynik próby (wariant B: `nohup` + proxy w `.htaccess`)

- „Hello world” w Node 24 (ESM) uruchomiony przez `nohup setsid` na `127.0.0.1` i reguła `RewriteRule … [P,L]`
  w `.htaccess` subdomeny: `/api/…` przechodzi razem z parametrami zapytania. SSE przechodzi bez buforowania
  (zdarzenie co 1 s, po HTTP i HTTPS).
- Proces przeżył zamknięcie sesji SSH. Po 30 min bez ruchu działał (RSS 58 MB z `--max-old-space-size=96`).
  Po 3 h bez ruchu nadal działał (RSS 29 MB) i odpowiadał przez proxy; usypiania procesów nie widać. Potem próbę
  usunęliśmy (2026-12-16): proces zatrzymany, `.htaccess` subdomeny przywrócony, katalog próby skasowany.
- Pamięć NestJS z zadania 8 (pomiar lokalny): ok. 244 MB RSS bez flag, ok. 100 MB
  z `--max-old-space-size=128 --max-semi-space-size=2`. W limicie z G15 (ok. 256 MB) mieści się tylko z tymi
  flagami, więc są obowiązkowe.
- Wariant A (Passenger z panelu) niesprawdzony. Node 24 jest w selektorze (wyżej). `dist/main.js` używa `await`
  na najwyższym poziomie, więc `require()` kończy się błędem `ERR_REQUIRE_ASYNC_MODULE` i potrzebny jest plik
  `app.cjs` z `import()`.

## Uwagi z review Fable (do zadania 9 i etapu 5)

- Brak nagłówka HSTS. Przekierowania HTTP → HTTPS na początku nie było; po 3 h serwer już je robił (301, poza
  `.htaccess`, źródło nieustalone). W zadaniu 9 dodajemy własną regułę przekierowania i HSTS, a `smoke.sh` sprawdza oba.
- Reguła `^api/(.*)$` nie łapie samego `/api`. W zadaniu 9: `RewriteRule ^api(/.*)?$ http://127.0.0.1:<port>/api$1 [P,L]`
  (cel `/api$1`, bez ukośnika po `api`, inaczej API dostaje `//`).
- `vot.pl` nie jest na Public Suffix List: inne strony `*.vot.pl` są dla przeglądarki tą samą stroną (same-site)
  i mogą ustawiać ciasteczka dla `vot.pl`; `SameSite` ich nie zatrzyma. Dlatego w etapie 5: ciasteczka (sesja i `state`
  OAuth) z prefiksem `__Host-`, a zapytania zmieniające dane przechodzą tylko z `Sec-Fetch-Site: same-origin` albo
  z `Origin` równym dokładnie adresowi WeatherHub (`same-site` nie wystarcza). Alternatywa przed etapem 5: własna domena.
- Interfejs loopback jest wspólny dla kont na serwerze: inne konto może wywołać API na `127.0.0.1` albo zająć jego
  port, gdy API nie działa. API nie ufa adresowi `127.0.0.1` ani nagłówkom `X-Forwarded-*`. Watchdog w wariancie B
  sprawdza, czy port trzyma proces z jego pliku PID, a nie tylko odpowiedź `curl`; port nie jest zarezerwowany
  dla konta, jest wspólny dla kont na serwerze (A2). Wariant A (Passenger) może tego portu nie potrzebować.
- ModSecurity odrzuca POST bez `Content-Length` (406). LiteSpeed normalizuje ścieżki (`a%2Fb` → `a/b`, `//` → `/`),
  więc API nie może polegać na zakodowanym ukośniku w ścieżce.
- Proces próby był publiczny i zdradzał wersję Node: usunięty 2026-12-16.

# Plan etapu 3 (grilling, 2026-12-20)

Szczegóły i uzasadnienia w [plans/2026-12-20-etap-3-klimat-wydanie.md](plans/2026-12-20-etap-3-klimat-wydanie.md), sekcja „Decyzje”.

| # | Pytanie | Status |
|---|---|---|
| K1 | Zakres klimatu w etapie 3 | ustalone: „dziś na tle 30 lat” i odchylenia ostatnich 30 dni; archiwum od 1940, trend i porównanie miast w etapie 4 |
| K2 | Okres normy | ustalone: stała norma WMO 1991–2020 |
| K3 | Źródło i budżet | ustalone: Open-Meteo ERA5 per oczko 0,25° na stałe, pula 4000 wywołań dziennie (1000 zawsze dla prognozy), limit na osobę, nocne wypełnianie polskich miast, zapas NASA POWER z dopiskiem „przybliżenie” |
| K4 | Testy i audyt | ustalone: Playwright w CI, Lighthouse ręcznie, audyt WCAG 2.1 AA |
| K5 | Stara wersja v1 | ustalone: adres już nie istnieje w DNS, nic nie robimy |

# Plan etapu 4a (rozmowa, 2026-12-21)

Szczegóły w [plans/2026-12-21-etap-4a-mapa.md](plans/2026-12-21-etap-4a-mapa.md), sekcja „Decyzje”.

| # | Pytanie | Status |
|---|---|---|
| M1 | Podział etapu 4 | ustalone: 4a mapa (`v2.1.0`), 4b dane z Polski (`v2.2.0`), 4c archiwum klimatu (`v2.3.0`), przed każdą częścią rozmowa i osobny plan |
| M2 | Radar | ustalone: na później |
| M3 | Powiat dla ostrzeżeń | ustalone: kod TERYT najbliższej miejscowości w GeoNames (admin2), granice GUGiK tylko do rysowania obszarów |
| M4 | Obszar i miasta | ustalone: start na Polsce, przesuwanie po świecie, 18 miast wojewódzkich |
| M5 | Suwak | ustalone: od teraz do +48 h co godzinę, bez autostartu przy ograniczeniu ruchu |
| M6 | Kliknięcie w punkt | ustalone: panel z najbliższą miejscowością (do 5 km) albo współrzędnymi |
| M7 | Dostępność mapy | ustalone: znaczniki jako przyciski, tabela miast jako wersja tekstowa |
| M8 | Biblioteka i podkład | ustalone: `maplibre-gl`, OpenFreeMap `positron` i `dark`, ładowane tylko na `/map` |

# Plan etapu 4b (rozmowa, 2026-12-23)

Szczegóły w [plans/2026-12-23-etap-4b-dane-z-polski.md](plans/2026-12-23-etap-4b-dane-z-polski.md), sekcja „Decyzje”.

| # | Pytanie | Status |
|---|---|---|
| N1 | Warstwy mapy | ustalone: jedna naraz (Pogoda, Ostrzeżenia, Powietrze, Rzeki), suwak tylko przy Pogodzie |
| N2 | Ostrzeżenia na mapie | ustalone: meteo jako kolor powiatów i lista, hydrologiczne tylko na liście |
| N3 | Rzeki | ustalone: wodowskazy ze stanem ostrzegawczym i alarmowym; na stronie miejsca najbliższy do 20 km, ze strzałką z ostatniej doby |
| N4 | Powietrze | ustalone: na stronie miejsca model dla każdego miejsca i stacja GIOŚ do 10 km; na mapie tylko stacje |
| N5 | Ostrzeżenia poza mapą | ustalone: na górze strony miejsca i znak przy zapisanych miejscach |
| N6 | Ostrzeżenia po angielsku | ustalone: nazwa, stopień i godziny; opis po polsku |
| N7 | Powiat dla punktu | ustalone (zmiana M3): z granic PRG, tych samych co na mapie, zamiast z GeoNames |
| N8 | Archiwum klimatu (4c) | ustalone: 21 miast z mapy; średnia rok po roku z trendem i rekordy na stronie klimatu miasta, osobna strona porównania dwóch miast |
| N9 | Tryb pracy w 4b i 4c | ustalone: bez pytania o zgodę na commity, PR-y, merge i wydania `v2.2.0` i `v2.3.0`; każde zadanie dokładnie, z review Fable |

# Plan etapu 5 (rozmowa, 2026-12-24)

Konta: [plans/2026-12-24-etap-5a-konta.md](plans/2026-12-24-etap-5a-konta.md), sekcja „Decyzje”. Pulpit: [plans/2026-12-25-etap-5b-pulpit.md](plans/2026-12-25-etap-5b-pulpit.md).

| # | Pytanie | Status |
|---|---|---|
| S1 | Własna domena | ustalone: nie, zostaje obecny adres; Google pokaże przy logowaniu domenę zamiast nazwy aplikacji |
| S2 | Hosting kont | ustalone: ten sam serwer, z minimum danych (ponowna ocena G15); port API na wspólnym serwerze sprawdza zadanie 0 planu 5a |
| S3 | Biblioteka logowania | ustalone: Better Auth |
| S4 | Dane o osobie | ustalone: nazwa, e-mail, identyfikator i mała kopia zdjęcia u nas; bez IP i tokenów dostępu |
| S5 | Co synchronizujemy | ustalone: zapisane miejsca, jednostki, motyw, w 5b układ pulpitu; ostatnio oglądane miejsce nie |
| S6 | Pierwsze logowanie i wylogowanie | ustalone: miejsca gościa dołączają bez powtórek, w ustawieniach wygrywa konto; po wylogowaniu lista znika z przeglądarki |
| S7 | Podział | ustalone: 5a konta (`v2.4.0`), 5b pulpit (`v2.5.0`) |
| S8 | Tryb pracy | ustalone: jak w etapie 4; nowe pakiety i zmiany na serwerze za zgodą |
| S9 | Konto z hasłem | ustalone (zmiana E2): tak, z potwierdzeniem adresu i resetem hasła, maile z naszego hostingu |
| S10 | GitHub | ustalone: tak, obok Google |
| S11 | Zdjęcie | ustalone: z Google albo GitHuba, kopia u nas; konto z hasłem ma inicjały |
| S12 | Miejsce pulpitu | ustalone: osobna strona „Pulpit” w menu, strona główna bez zmian |
| S13 | Kafelki | ustalone: pogoda teraz, 48 godzin, kilka dni, na tle normy, powietrze, ostrzeżenia, rzeka, klimat od 1940; każdy z wybranym miejscem, najwyżej 12 |
| S14 | Układanie | ustalone: kolejność i rozmiar (mały, szeroki), bez dowolnych pozycji; mysz i palec przeciąganiem, klawiatura przyciskami |
| S15 | Pulpit gościa po zalogowaniu | ustalone: przechodzi na konto, jeśli konto nie ma swojego; inaczej wygrywa konto |
| S16 | API na wspólnym serwerze | sprawdzone 2026-12-24: przed włączeniem kont API schodzi z portu na gniazdo uniksowe, a ruch podaje mu mały przekaźnik w Node uruchamiany przez LiteSpeed na naszym koncie; szczegóły w zadaniu 0 planu 5a |
| S17 | Wysyłka maili | sprawdzone 2026-12-24: przez `/usr/sbin/sendmail`, bez hasła; najwyżej 100 dziennie |
| S18 | Lista urządzeń | ustalone 2026-12-28: tak, z ogólną nazwą przeglądarki i systemu (np. „Chrome, Windows”), bez wersji, modelu i IP; wydanie `v2.6.0` |
| S19 | Aplikacja (PWA) | ustalone 2026-12-28: tak, z pakietem `@vite-pwa/nuxt`; kopia tylko, gdy serwer nie odpowiada (brak sieci albo kilka sekund ciszy), zawsze z godziną danych; ostrzeżeń IMGW nie pokazujemy z kopii; nic o koncie w kopii, wylogowanie kasuje zapamiętane dane; wydanie `v2.7.0` |
