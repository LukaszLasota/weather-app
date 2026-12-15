# Otwarte pytania

Stan na 2026-12-15. Omawiamy je po kolei, jedno na raz. Po odpowiedzi status zmienia się na „ustalone”,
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
| 10 | Aktywności w planerze | wstępnie: lista z propozycji; szczegóły w etapie 6 |
| 11 | ORM | ustalone: Drizzle |
| 12 | Metoda logowania | zmienione (E2): tylko Google + GitHub |
| 13 | Hosting | ustalone: cyber_Folks (współdzielony), lokalnie DDEV |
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
  **Zmienione (P1, 2026-12-15): klimat.** Nowa kolejność: 3 klimat (wydanie), 4 mapa, 5 konta i pulpit, 6 planer.
- **6b.** Pulpit z kafelkami do przeciągania: w zakresie czy nie? Rekomendacja: **tak, po etapie 3**, z układem zapisanym na koncie.
  **Ustalone (2026-12-15): tak, razem z kontami (po E1: etap 4).** Układ edytowany na froncie (tryb „Edytuj układ”, przeciąganie + obsługa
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
przez Google lub GitHub od razu zakłada konto, bez osobnej rejestracji. Łączenie kont z tym samym e-mailem: do ustalenia w etapie 3.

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
Odrzucone: „dziś na tle 30 lat jednym zapytaniem” (może zużyć więcej limitu, rozstrzygnie dokumentacja w etapie 5);
linki `vscode-remote` w dokumentach (w plikach ich nie ma).

| # | Pytanie | Status |
|---|---|---|
| E1 | Mapa przed kontami | ustalone: tak (nowa kolejność: 3 mapa, 4 konta i pulpit) |
| E2 | Mniej metod logowania | ustalone: tylko Google + GitHub; passkeys i hasło na później |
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
| P2 | Skille zewnętrzne (Vue, Pinia, testy Vue, Reka UI, nuxt-i18n, Drizzle, dostępność) + serwer MCP Nuxta | propozycja w planie etapu 0, zadanie 2 (2026-12-15, `SKILL.md` przeczytane): 7 skilli + serwer MCP Nuxta; `drizzle-orm` pominięty, bo pisany pod PostgreSQL; bez antfu i skilla Nuxt 5; NestJS przycięty; nic jeszcze niezainstalowane |
