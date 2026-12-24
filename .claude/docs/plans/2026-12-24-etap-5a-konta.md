# Etap 5a: Konta — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** opcjonalne konto (Google, GitHub albo e-mail i hasło), które przenosi zapisane miejsca i ustawienia między urządzeniami, z eksportem i usunięciem danych. Wydanie `v2.4.0`. Pulpit (5b, `v2.5.0`) dostaje osobny plan.

**Architektura:** Better Auth działa w procesie NestJS pod `/api/auth/*`, za naszą listą dozwolonych ścieżek, z tabelami w Drizzle. Własne trasy `/api/account*` trzymają dane konta. Front zostaje statyczny: stan logowania zna tylko przeglądarka, a gość nie wysyła żadnego zapytania o konto.

**Stos:** `better-auth` 1.7 (zgoda z 2026-12-24) i `nodemailer` 11 z `@types/nodemailer` (**czeka na zgodę**), oba tylko w `apps/api`. Front bez nowych zależności.

**Spec:**
- [../master-plan.md](../master-plan.md): wiersze „Konto”, „Logowanie”, „Prywatność”, etap 5a.
- [../open-questions.md](../open-questions.md): uwagi z review Fable do etapu 5, G15, sekcja „Plan etapu 5”.
- Decyzje z rozmowy 2026-12-24 (niżej).

## Global Constraints

- Obowiązuje wszystko z „Global Constraints” etapów 0–4: gałąź z `main` i PR na każde zadanie, kod i commity po angielsku, **każdy merge wdraża na produkcję**, sekrety, adres i dane serwera nigdy w repo, czacie, logach ani PR-ach.
- Zgoda Łukasza z 2026-12-24: commity, pushe, PR-y, merge i oba wydania etapu 5 bez pytania, z informacją. **Nowe pakiety i zmiany na serwerze poza zwykłym wdrożeniem nadal wymagają zgody.**
- Konta są wyłączone, dopóki serwer nie ma `AUTH_SECRET` i `APP_ORIGIN`; każda metoda logowania włącza się osobno, gdy ma swoją konfigurację. Bez niej API startuje jak dziś, a front nie pokazuje logowania. Dzięki temu zadania 1–7 mogą wchodzić na produkcję po kolei.
- Tryb gościa działa bez zmian i bez dodatkowych zapytań, także gdy baza albo logowanie nie działa.
- O osobie zapisujemy tylko: nazwę, e-mail, identyfikator u dostawcy, małe zdjęcie i skrót hasła. Bez adresu IP, przeglądarki i tokenów dostępu.
- Ciasteczka z prefiksem `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`. Zapytania zmieniające dane tylko z `Sec-Fetch-Site: same-origin` albo z `Origin` równym `APP_ORIGIN`.
- Wszystko pod `/api/auth` i `/api/account` z `Cache-Control: no-store`; logi bez e-maili, tokenów i adresów URL z parametrami.
- Migracje tylko dodają tabele. Proces API mieści się w 256 MB (powyżej watchdog go restartuje).
- PL i EN, oba motywy, WCAG 2.1 AA, od 320 px; Lighthouse pozostałych stron bez zmian.

## Decyzje (rozmowa 2026-12-24)

- **Q1 Adres:** zostaje obecny, bez własnej domeny. Google pokaże przy logowaniu domenę zamiast nazwy aplikacji.
- **Q2 Hosting:** zostajemy na wspólnym serwerze, z minimum danych.
- **Q3 Biblioteka:** Better Auth.
- **Q4 i Q11 Dane:** nazwa, e-mail, identyfikator i zdjęcie; mała kopia zdjęcia u nas. Konto z hasłem ma inicjały, bez wgrywania plików.
- **Q5 Synchronizacja:** zapisane miejsca (do 20), jednostki, motyw, w 5b układ pulpitu. Ostatnio oglądane miejsce zostaje w przeglądarce.
- **Q6 Pierwsze logowanie:** miejsca gościa dołączają bez powtórek, w ustawieniach wygrywa konto; po wylogowaniu lista znika z przeglądarki.
- **Q7 i Q8:** 5a `v2.4.0`, 5b `v2.5.0`; tryb pracy jak w etapie 4.
- **Q9 Hasło:** rejestracja e-mailem i hasłem z potwierdzeniem adresu i „nie pamiętam hasła”; maile z naszego hostingu (zmiana E2).
- **Q10 GitHub:** drugi przycisk obok Google.
- Sesja 30 dni, „wyloguj wszędzie”, usunięcie konta od razu po ponownym zalogowaniu, eksport JSON, konta z tym samym e-mailem łączone ręcznie w ustawieniach.
- Pulpit (Q12–Q15): sekcja „Plan etapu 5” w `open-questions.md`.

Rozstrzygnięcia Claude'a (do korekty):
- **Hasło:** 10–128 znaków, bez wymogu cyfr i symboli. Liczenie skrótu zajmuje 32 MB, więc najwyżej dwa naraz, a kolejka ma limit (potem 503).
- **Linki w mailach** prowadzą do naszej strony z tokenem po `#`: nie trafia do logów serwera, a skaner poczty nie zużyje go samym otwarciem. Potwierdzenie ważne 24 h, reset 1 h.
- **Niepotwierdzona rejestracja nie blokuje właściciela adresu:** gdy Google albo GitHub poda ten sam, potwierdzony u siebie adres, niepotwierdzone konto znika. Pozostałe niepotwierdzone usuwamy po 7 dniach.
- **Zajęty adres:** formularz zawsze odpowiada tak samo („sprawdź pocztę”), a właściciel dostaje mail, że konto już ma.
- **Konflikt między urządzeniami:** dane konta mają numer wersji; przy różnicy front łączy zmiany trójstronnie (ostatnia wspólna wersja, lokalna, z konta). Scalanie gościa to ten sam algorytm z pustą wersją wspólną.
- **Bez wtyczki społecznościowej Better Auth dla NestJS i bez klienta Better Auth na froncie:** wystarczy montaż jednej funkcji i zwykłe `fetch`.

## Fakty (sprawdzone 2026-12-24)

- Better Auth 1.7.32 (źródła paczki): przedrostek ciasteczek i atrybuty są konfigurowalne; `account.accountLinking.disableImplicitLinking` istnieje; adapter Drizzle obsługuje MySQL bez `.returning()` i `drizzle-orm` 0.45; telemetria domyślnie wyłączona; skrót hasła to scrypt N=16384, r=16.
- `advanced.ipAddress.disableIpTracking` **wyłącza też limity prób**. Dlatego nie używamy tej opcji: adres do limitów podaje nasz nagłówek (klient nie może go nadpisać), a `ipAddress` i `userAgent` czyścimy w `databaseHooks.session.create.before`.
- Baza ma porównywanie `utf8mb4_general_ci`: `josé@…` i `jose@…` to dla niej ten sam tekst.
- Serwer: Exim odpowiada na `127.0.0.1:25` i `:587`; adres WeatherHub ma w DNS rekordy MX, SPF (`-all`), DKIM i DMARC (`p=none`). Dostarczalność niesprawdzona.
- Google: marka aplikacji wymaga potwierdzonej domeny, a `vot.pl` nie jest nasza i nie ma jej na Public Suffix List. Czy sam zakres `openid email profile` przejdzie bez weryfikacji, okaże się przy zakładaniu klienta (zadanie 3).
- `Strict-Transport-Security` ma nadal `max-age=86400`, choć po wydaniu z etapu 3 miał być rok.

## Ryzyka

- **Port API na wspólnym serwerze.** Gdy API nie działa, inne konto na tym serwerze mogłoby zająć jego port i dostać ciasteczka oraz hasła wysyłane przez proxy; watchdog sprawdza API co 15 minut. Zadanie 0 bada, czy LiteSpeed potrafi łączyć się z gniazdem uniksowym (dostęp tylko dla naszego konta). Jeśli nie, decyzja wraca do Łukasza przed włączeniem haseł.
- **Przejęcie którejś ze stron WordPress** daje dostęp do bazy i `.env` (G15, przyjęte w Q2). Skróty haseł są solone, tokenów dostępu nie ma.
- **Google może odmówić klienta na tym adresie.** GitHub i hasło działają niezależnie.

## Review Focus

1. **Dwa adresy różniące się akcentem albo wielkością liter:** nigdy nie trafiają na to samo konto.
2. **Inna osoba loguje się w tej samej przeglądarce:** jej konto nie dostaje miejsc poprzedniej, także gdy sesja tamtej wygasła, a nie została zamknięta.
3. **Zmiany na dwóch urządzeniach albo w dwóch kartach naraz:** dodane miejsce nie ginie, usunięte nie wraca; przy ponad 20 miejscach użytkownik widzi, ile się nie zmieściło.
4. **Zalewanie rejestracji:** cudza skrzynka nie dostaje serii maili, a proces API nie przekracza pamięci.
5. **Baza albo poczta nie działa:** prognoza i tryb gościa działają, a strona konta mówi, co się stało, zamiast wylogować.

---

## Zadanie 0: Próba na serwerze (wymaga zgody)

- [ ] **Krok 1:** mail testowy przez `127.0.0.1:25` na adres wskazany przez Łukasza: dociera, SPF i DKIM `pass`, nie w spamie; limit maili pakietu z panelu.
- [ ] **Krok 2:** próba w osobnym katalogu: proxy `.htaccess` do gniazda uniksowego; wynik i decyzja w `open-questions.md`; katalog próby usunięty.
- [ ] **Krok 3:** sprawdzić w panelu kopie zapasowe bazy (ile dni), potrzebne do polityki prywatności.

## Zadanie 1: Rdzeń logowania w API

**Gałąź:** `feat/auth-core`.

**Pliki:** `apps/api/src/auth/{auth.config,auth.factory,auth.module,auth.middleware,same-origin.guard,session.guard}.ts`, `apps/api/src/db/schema.ts`, `apps/api/drizzle/0006_accounts.sql`, `apps/api/src/config/config.ts`, `packages/shared/src/account.ts`, `apps/api/test/auth.e2e-spec.ts`.

- [ ] **Krok 1:** migracja: `users`, `auth_accounts`, `sessions`, `auth_verifications` (klucze obce z `ON DELETE CASCADE`). Kolumny `email`, `token`, `identifier`, `provider_id`, `account_id` z `COLLATE utf8mb4_bin`; test na bazie: `josé@example.com` i `jose@example.com` to dwa konta.
- [ ] **Krok 2:** `loadConfig` czyta `APP_ORIGIN`, `AUTH_SECRET` (min. 32 znaki), `GOOGLE_CLIENT_ID/SECRET`, `GITHUB_CLIENT_ID/SECRET`, `SMTP_URL`, `MAIL_FROM` → `auth: AuthConfig | null`; niepełna para to błąd z nazwą zmiennej, bez wartości.
- [ ] **Krok 3:** `createAuth(config, db, mail)`: sesja 30 dni odświeżana raz na dobę, `freshAge` 10 min, ciasteczka `__Host-weatherhub.*`, `disableImplicitLinking`, bez zapisu IP, przeglądarki i tokenów, własny logger (tylko kody).
- [ ] **Krok 4:** montaż przed parserem treści; lista dozwolonych ścieżek i metod, reszta 404; test przechodzi po wszystkich trasach biblioteki, więc nowa trasa po aktualizacji nie otworzy się sama.
- [ ] **Krok 5:** `SameOriginGuard` i `SessionGuard`; `GET /api/account/options` → `{ password, google, github }` i `GET /api/account` → konto albo 401 `not_signed_in`; testy: `same-site`, obcy i brakujący `Origin` → 403.
- [ ] **Krok 6:** limity w pamięci: logowanie 5/min i 30/h z adresu IP oraz 20/h na e-mail; test: podrobiony nagłówek z adresem nie omija limitu.
- [ ] **Krok 7:** OpenAPI, `docs/api.md`, `.env.example`, DDEV; gate, Fable, DeepSeek (raz, ręcznie), PR, CI i CodeRabbit, merge, produkcja.

## Zadanie 2: E-mail i hasło

**Gałąź:** `feat/auth-password`.

- [ ] **Krok 1:** `MailService` (`nodemailer`, `SMTP_URL`; lokalnie Mailpit z DDEV): potwierdzenie adresu, reset hasła, „masz już konto”; PL i EN, tekst i prosty HTML; wysyłka nie wstrzymuje odpowiedzi, błąd w logu bez adresu.
- [ ] **Krok 2:** limit maili: 3 na godzinę i 5 na dobę na adres, 100 na dobę łącznie (nie więcej niż limit pakietu z zadania 0); rejestracja 5/h z adresu IP.
- [ ] **Krok 3:** rejestracja, potwierdzenie, logowanie, reset i zmiana hasła; reset wylogowuje wszystkie urządzenia; konto z Google może ustawić hasło tą samą drogą; bez potwierdzenia adresu nie ma sesji.
- [ ] **Krok 4:** najwyżej dwa skróty haseł naraz; test: 50 równoległych logowań nie przekracza limitu pamięci, a prognoza odpowiada.
- [ ] **Krok 5:** sprzątanie co godzinę: wygasłe sesje i tokeny, konta niepotwierdzone po 7 dniach.
- [ ] **Krok 6:** dokumentacja, gate, Fable, PR, merge, produkcja.

## Zadanie 3: Google i GitHub

**Gałąź:** `feat/auth-social`.

- [ ] **Krok 1:** instrukcja dla Łukasza w `docs/deployment.md` (klient Google i GitHub, adresy zwrotne `/api/auth/callback/google` i `/api/auth/callback/github`, polityka prywatności); klienci zakładani od razu, żeby odmowa Google wyszła wcześnie.
- [ ] **Krok 2:** logowanie, pierwszy raz zakłada konto; testy z podstawionymi odpowiedziami dostawców: zły `state`, odmowa użytkownika, brak e-maila, e-mail niepotwierdzony u dostawcy.
- [ ] **Krok 3:** adres zajęty przez inne konto: powrót na stronę logowania z wyjaśnieniem; niepotwierdzona rejestracja z tym adresem ustępuje; łączenie i odłączanie w ustawieniach, nigdy ostatniej metody.
- [ ] **Krok 4:** zdjęcie: tabela `user_avatars`, pobranie 96 px tylko z `*.googleusercontent.com` i `avatars.githubusercontent.com`, do 100 KB, typ sprawdzony po zawartości, bez przekierowań na inne adresy; `GET /api/account/avatar` tylko dla właściciela. Błąd pobrania nie przerywa logowania.
- [ ] **Krok 5:** dokumentacja, gate, Fable, PR, merge, produkcja.

## Zadanie 4: Dane konta

**Gałąź:** `feat/account-data`.

**Interfejsy** (`packages/shared/src/account.ts`): `savedPlaceSchema`, `accountSettingsSchema`, `accountDataSchema` = `{ version, places, settings | null }`, `mergePlaces(base, local, remote): { places, dropped }`. Front korzysta z tego samego typu miejsca co API.

- [ ] **Krok 1:** `mergePlaces` z testami: gość i konto, dodanie i usunięcie po obu stronach, to samo miejsce z różnymi nazwami, ponad 20.
- [ ] **Krok 2:** tabela `account_data` (jeden wiersz na konto); `GET` i `PUT /api/account/data` z `version`; zapis warunkowy w jednym zapytaniu, inna wersja: 409 `version_conflict` z aktualnymi danymi.
- [ ] **Krok 3:** `GET /api/account/export` (plik JSON: profil, metody logowania, miejsca, ustawienia), `DELETE` konta po świeżym logowaniu, wylogowanie wszędzie; test: po usunięciu w żadnej tabeli nie zostaje wiersz tej osoby.
- [ ] **Krok 4:** dokumentacja, gate, Fable, PR, merge, produkcja.

## Zadanie 5: Strony logowania

**Gałąź:** `feat/web-sign-in`.

- [ ] **Krok 1:** `stores/account.ts` i `utils/api.ts` (`apiSend`); znacznik `weatherhub:account:v1` w przeglądarce: bez niego żadnego zapytania o konto (test e2e liczy zapytania gościa).
- [ ] **Krok 2:** strony `/account/sign-in`, `/account/sign-up`, `/account/forgot`, `/account/reset`, `/account/verify` (`noindex`): etykiety, `autocomplete`, błędy przy polach i w podsumowaniu, pokazywanie hasła, menedżery haseł działają.
- [ ] **Krok 3:** przycisk konta w nagłówku (44 px, zdjęcie albo inicjały, to samo miejsce w obu stanach, bez przesunięć od 320 px).
- [ ] **Krok 4:** polityka prywatności PL i EN: co zapisujemy, po co, jak długo, kopie zapasowe, Google i GitHub, ciasteczka, usunięcie i eksport. **Wchodzi przed włączeniem kont.**
- [ ] **Krok 5:** Storybook, axe, klawiatura, zrzuty dla Łukasza do wglądu; gate, Fable, PR, merge, produkcja.

## Zadanie 6: Strona konta i synchronizacja

**Gałąź:** `feat/web-account`.

- [ ] **Krok 1:** `/account`: profil, metody logowania (połącz, odłącz, ustaw hasło), eksport, wyloguj, wyloguj wszędzie, usuń konto z potwierdzeniem.
- [ ] **Krok 2:** `useAccountSync`: scalenie przy pierwszym logowaniu z informacją, ile miejsc doszło i ile się nie zmieściło; potem zapis po każdej zmianie, odczyt przy starcie i powrocie do karty; bez sieci zmiany czekają.
- [ ] **Krok 3:** wylogowanie, wygasła sesja i inny użytkownik: lista i ostatnie miejsce znikają, jednostki i motyw zostają; błąd 5xx nikogo nie wylogowuje.
- [ ] **Krok 4:** e2e z prawdziwym API i bazą: rejestracja z mailem, dwa urządzenia, konflikt, wylogowanie, usunięcie konta.
- [ ] **Krok 5:** gate, Fable, PR, merge, produkcja.

## Zadanie 7: Włączenie i wydanie `v2.4.0`

- [ ] **Krok 1 (wymaga zgody):** Łukasz wpisuje sekrety do `shared/.env` na serwerze; restart API; próba wszystkich trzech metod, maila i usunięcia konta na produkcji.
- [ ] **Krok 2:** `smoke.sh` sprawdza ciasteczka (`__Host-`, `Secure`, `HttpOnly`) i `no-store`; HSTS na rok.
- [ ] **Krok 3:** przegląd bezpieczeństwa całości (Fable i DeepSeek), audyt dostępności, Lighthouse, README, `docs/accessibility.md`, wersje, `master-plan.md`.
- [ ] **Krok 4:** gate, PR, merge, tag i GitHub Release.

## Poza zakresem

Passkeys, logowanie dwuskładnikowe, zmiana adresu e-mail, wgrywanie zdjęć, profile aktywności i alerty. Nagłówek CSP: etap 6.
