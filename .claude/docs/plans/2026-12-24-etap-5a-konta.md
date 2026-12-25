# Etap 5a: Konta — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** opcjonalne konto (Google, GitHub albo e-mail i hasło), które przenosi zapisane miejsca i ustawienia między urządzeniami, z eksportem i usunięciem danych. Wydanie `v2.4.0`. Pulpit (5b, `v2.5.0`) dostaje osobny plan.

**Architektura:** Better Auth działa w procesie NestJS jako biblioteka: nasze kontrolery pod `/api/auth/*` i `/api/account*` wołają jej funkcje, a jej własne trasy nie są wystawione. Tabele są w Drizzle. Front zostaje statyczny: stan logowania zna tylko przeglądarka, a gość nie wysyła żadnego zapytania o konto.

**Stos:** `better-auth` 1.7 (zgoda z 2026-12-24) i `nodemailer` 11 z `@types/nodemailer` (**czeka na zgodę**), oba tylko w `apps/api`. Front bez nowych zależności.

**Spec:**
- [../master-plan.md](../master-plan.md): wiersze „Konto”, „Logowanie”, „Prywatność”, etap 5a.
- [../open-questions.md](../open-questions.md): uwagi z review Fable do etapu 5, G15, sekcja „Plan etapu 5”.
- Decyzje z rozmowy 2026-12-24 (niżej).

## Global Constraints

- Obowiązuje wszystko z „Global Constraints” etapów 0–4: gałąź z `main` i PR na każde zadanie, kod i commity po angielsku, **każdy merge wdraża na produkcję**, sekrety, adres i dane serwera nigdy w repo, czacie, logach ani PR-ach.
- Zgoda Łukasza z 2026-12-24: commity, pushe, PR-y, merge i oba wydania etapu 5 bez pytania, z informacją. **Nowe pakiety i zmiany na serwerze poza zwykłym wdrożeniem nadal wymagają zgody.**
- Konta są wyłączone, dopóki serwer nie ma `AUTH_SECRET` i `APP_ORIGIN`; każda metoda logowania włącza się osobno. Brak albo błąd tej konfiguracji wyłącza tylko konta (wpis w logu i `accounts: "misconfigured"` w `/api/status`), nigdy startu API ani migracji. Front ma flagę czasu budowania `accounts` (do zadania 7 ukrywa przycisk i linki, strony `/account/*` działają z adresu), więc zadania 1–6 mogą wchodzić na produkcję po kolei.
- Tryb gościa działa bez zmian i bez dodatkowych zapytań, także gdy baza albo logowanie nie działa.
- O osobie zapisujemy tylko: nazwę, e-mail, identyfikator u dostawcy, małe zdjęcie i skrót hasła. Bez adresu IP, przeglądarki i tokenów dostępu.
- Ciasteczka z nazwą zaczynającą się od `__Host-`, `Secure`, `HttpOnly`, `SameSite=Lax`, także `state` OAuth. Zapytania zmieniające dane, również pod `/api/auth`, tylko z `Sec-Fetch-Site: same-origin` albo z `Origin` równym `APP_ORIGIN`.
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
- **Linki w mailach** prowadzą do naszej strony z tokenem po `#`, a strona wysyła go w treści POST: nie trafia do logów serwera, a skaner poczty nie zużyje go otwarciem linku. Potwierdzenie ważne 24 h, reset 1 h.
- **Potwierdzenie adresu wymaga hasła z rejestracji** i od razu loguje. Kto dostał mail z cudzej rejestracji na swój adres, nie zatwierdzi jej przez pomyłkę. Udany reset hasła też potwierdza adres, więc właściciel zawsze ma wyjście.
- **Niepotwierdzona rejestracja nie blokuje właściciela adresu.** „Niepotwierdzone” to zawsze tylko oczekująca rejestracja hasłem. Ustępuje nowej rejestracji na ten adres (nowy wiersz, stary link nieważny), ale tylko gdy nowy mail mieści się w limicie, i logowaniu przez Google albo GitHub; reszta znika po 7 dniach.
- **Google i GitHub tylko z adresem potwierdzonym u nich.** Inaczej powstałoby konto z cudzym adresem i trwałym dostępem.
- **Zajęty adres:** formularz zawsze odpowiada tak samo („sprawdź pocztę”), a właściciel dostaje mail, że konto już ma.
- **Synchronizacja:** dane konta mają numer wersji i identyfikator konta; zapis dla innego konta niż zalogowane serwer odrzuca. Przy innej wersji front łączy zmiany trójstronnie (ostatnia wspólna lista, lokalna, z konta); w ustawieniach wygrywa pole zmienione lokalnie od ostatniej wspólnej wersji. Scalanie gościa to ten sam algorytm z pustą wspólną listą, a ustawienia bierze z konta.
- **Bez wtyczki społecznościowej Better Auth dla NestJS i bez klienta Better Auth na froncie:** wystarczą własne kontrolery i zwykłe `fetch`.

## Fakty (sprawdzone 2026-12-24)

- Better Auth 1.7.32 (źródła paczki): `account.accountLinking.disableImplicitLinking` istnieje; adapter Drizzle obsługuje MySQL bez `.returning()` i `drizzle-orm` 0.45, transakcje trzeba włączyć (`transaction: true`); telemetria domyślnie wyłączona; skrót hasła to scrypt N=16384, r=16.
- Przy adresie https biblioteka dokleja do nazw ciasteczek `__Secure-`, więc sam `cookiePrefix: "__Host-weatherhub"` nie wystarcza. Potrzebne też `useSecureCookies: false`; wtedy `better-call` sam wymusza `Secure`, `Path=/` i brak `Domain`.
- `GET /verify-email` ma token w adresie, a token nie jest jednorazowy. Limity biblioteki działają tylko przy `NODE_ENV=production` (nie ustawiamy go) i mają jedno okno na ścieżkę. W `NODE_ENV=test` wyłącza się sprawdzanie pochodzenia.
- Dostawca z niepotwierdzonym adresem zakłada konto z sesją, a istniejący wiersz z tym adresem kończy logowanie błędem, zanim ruszy jakikolwiek hook. Oba przypadki trzeba obsłużyć we własnym `getUserInfo`.
- `advanced.ipAddress.disableIpTracking` **wyłącza też limity prób**. Dlatego nie używamy tej opcji: adres do limitów podaje nasz nagłówek (klient nie może go nadpisać), a `ipAddress` i `userAgent` czyścimy w `databaseHooks.session.create.before`.
- Baza ma porównywanie `utf8mb4_general_ci`: `josé@…` i `jose@…` to dla niej ten sam tekst.
- Serwer: Exim odpowiada na `127.0.0.1:25` i `:587`; adres WeatherHub ma w DNS rekordy MX, SPF (`-all`), DKIM i DMARC (`p=none`). Dostarczalność niesprawdzona.
- Google: marka aplikacji wymaga potwierdzonej domeny, a `vot.pl` nie jest nasza i nie ma jej na Public Suffix List. Czy sam zakres `openid email profile` przejdzie bez weryfikacji, okaże się przy zakładaniu klienta (zadanie 3).
- `Strict-Transport-Security` miał `max-age=86400`, choć po wydaniu z etapu 3 miał być rok; rok ustawia zadanie 5.

## Ryzyka

- **Port API na wspólnym serwerze.** Gdy API nie działa, inne konto na tym serwerze mogłoby zająć jego port i dostać ciasteczka oraz hasła wysyłane przez proxy; watchdog sprawdza API co 15 minut. Może też łączyć się z API wprost i podawać dowolny adres IP, czyli omijać limity. Zadanie 0 bada gniazdo uniksowe (dostęp tylko dla naszego konta), które zamyka oba. Jeśli się nie da: limity ratuje sekretny nagłówek z proxy, ale nie port, i decyzja wraca do Łukasza przed włączeniem kont.
- **Przejęcie którejś ze stron WordPress** daje dostęp do bazy i `.env` (G15, przyjęte w Q2). Skróty haseł są solone, tokenów dostępu nie ma.
- **Google może odmówić klienta na tym adresie.** GitHub i hasło działają niezależnie.
- **Wspólna domena `vot.pl`** (skutek Q1): inna strona `*.vot.pl` może przepełnić pulę ciasteczek i wylogować użytkownika. Podłożyć własnej sesji nie może dzięki `__Host-` i filtrowi nazw w API (`ownCookies`): przegląd z 2026-12-25 pokazał, że sam `__Host-` da się obejść niełamliwą spacją przed nazwą, bo Better Auth ją obcina.
- **Obcy może na godzinę zablokować komuś logowanie hasłem** (100 nieudanych prób; do 2026-12-25 na dobę, ale mógł przy tym zużyć też limit linków do resetu). Zdejmuje to reset hasła, który ma osobny limit maili; Google i GitHub działają dalej.
- **Swagger UI i Storybook** są pod tym samym adresem co sesja. Nagłówek CSP: zadanie 8; Storybook musi mieć w nim `unsafe-inline` i `unsafe-eval`.

## Review Focus

1. **Dwa adresy różniące się akcentem** to dwa konta; różniące się tylko wielkością liter to jedno.
2. **Inna osoba loguje się w tej samej przeglądarce:** jej konto nie dostaje miejsc poprzedniej, także gdy sesja tamtej wygasła, druga karta jest jeszcze otwarta albo czeka niewysłany zapis.
3. **Zmiany na dwóch urządzeniach albo w dwóch kartach naraz:** dodane miejsce nie ginie, usunięte nie wraca; przy ponad 20 miejscach użytkownik widzi, ile się nie zmieściło.
4. **Zalewanie rejestracji:** cudza skrzynka nie dostaje serii maili, a proces API nie przekracza pamięci.
5. **Baza, poczta albo zapora serwera zawodzi:** prognoza i tryb gościa działają, a strona konta mówi, co się stało. Listę z przeglądarki czyści tylko 401 `not_signed_in`, a API odpowiada tak wyłącznie wtedy, gdy sprawdziło sesję i jej nie ma.

---

## Zadanie 0: Próba na serwerze (wymaga zgody)

- [x] **Krok 1:** mail testowy (2026-12-24): `127.0.0.1:25` i `:587` odrzucają obcych odbiorców bez logowania (`550`), za to `/usr/sbin/sendmail` wysyła z naszego konta bez hasła, więc produkcja używa jego. Mail wysłany i doszedł na Gmaila (Łukasz, 2026-12-25); folder i wyniki SPF, DKIM i DMARC sprawdzamy przy próbie w zadaniu 7. Limit hostingu to co najmniej 1000 maili na dobę, nasz 100.
- [x] **Krok 2:** próba w osobnym katalogu: LiteSpeed nie przekazuje z `.htaccess` do gniazda uniksowego (500 albo 503), a gniazdo jako „external app” wymaga konfiguracji serwera, której nie mamy. **Działa mały przekaźnik w Node**, który LiteSpeed sam uruchamia na naszym koncie (dyrektywy `Passenger*` w `.htaccess`): łączy się z gniazdem 0600 w katalogu 0700, jeden proces 51–58 MB na cały ruch, mediana 45 ms wobec 44 ms przez port, po zabiciu wraca w 0,2 s, przy wyłączonym API odpowiada 503. `restart.txt` go nie odświeża od razu, nową wersję wczytuje dopiero po zabiciu procesu.
- [x] **Krok 3:** zapora przepuszcza wszystko, czego potrzebujemy: POST, PUT i DELETE (także bez treści), nazwy z apostrofem, hasła `' OR 1=1 --` i `<script>…`, adres powrotu Google z pełnymi `scope`, trzy `Set-Cookie` naraz, 204, 409 i 503 z `Retry-After`. Blokuje (403 ze stroną hostingu) hasło z `UNION SELECT … DROP TABLE … ../../etc/passwd`: front pokazuje wtedy tekst `blocked`. Podrobiony `X-Forwarded-For` zostaje z przodu, prawdziwy adres jest ostatni. Katalogi i procesy próby usunięte.
- [x] **Krok 4:** kopie zapasowe: do 28 dni, baza co 6 godzin (oficjalne parametry pakietów `wp_` hostingu; nasz pakiet nie jest tam wymieniony z nazwy).
- [ ] **Krok 5 (Łukasz):** klienci Google i GitHub według instrukcji ode mnie, od razu, żeby ewentualna odmowa Google wyszła wcześnie. Sekrety zostają u Łukasza do zadania 7.

## Zadanie 1: Rdzeń logowania w API

**Gałąź:** `feat/auth-core`.

**Zmiany wobec pierwszej wersji planu (2026-12-24):** biblioteki nie montujemy wcale. Trasy piszemy sami w kontrolerach, które wołają jej funkcje, więc nie ma listy dozwolonych ścieżek do pilnowania. Skutki, o których trzeba pamiętać w zadaniach 2–4 (z review Fable): (a) router biblioteki sprawdzał pochodzenie i adresy powrotu, więc `SameOriginGuard` jest jedyną ochroną, a `callbackURL`, `errorCallbackURL`, `newUserCallbackURL` i `redirectTo` są stałymi po stronie serwera, nigdy wartością od klienta; (b) funkcje dla zalogowanych biorą błąd bazy za brak sesji i dają 401, więc przed każdą pytamy najpierw `AuthService.session()`, które odróżnia 503, a gdy mimo to zwróci 401, pytamy jeszcze raz: tylko brak sesji daje 401, wszystko inne 503; (c) wylogowanie biblioteki zgłasza sukces także wtedy, gdy zapytanie się nie udało, więc sesje usuwamy sami. Tabele nie mają kolumn na adres IP, przeglądarkę i tokeny dostawców, więc nie da się ich zapisać nawet przez pomyłkę. Stan logowania u dostawcy trzyma zaszyfrowane ciasteczko zamiast wiersza w bazie. `AttemptLimiter` i pole `mail` w `options` powstają w zadaniu 2, `onAPIError.errorURL` w zadaniu 3, bo tam są pierwszy raz potrzebne.

**Pliki:** `apps/api/src/auth/{auth-config,auth,auth.module,auth.service,auth.controller,account.controller,same-origin.guard,session.guard}.ts`, `apps/api/src/db/schema.ts`, `apps/api/drizzle/0006_accounts.sql`, `apps/api/src/config/config.ts`, `packages/shared/src/{account,status}.ts`, `apps/api/test/account.e2e-spec.ts`.

- [x] **Krok 1:** migracja: `users`, `auth_accounts`, `sessions`, `auth_verifications` (klucze obce z `ON DELETE CASCADE`). Kolumny `email`, `token`, `identifier`, `provider_id`, `account_id` z `COLLATE utf8mb4_bin`; test na bazie: `josé@example.com` i `jose@example.com` to dwa konta, `Jan@` i `jan@` jedno.
- [x] **Krok 2:** `loadAuthSetup(env)` czyta `APP_ORIGIN`, `AUTH_SECRET` (min. 32 znaki), `GOOGLE_CLIENT_ID/SECRET`, `GITHUB_CLIENT_ID/SECRET`, `SMTP_URL`, `MAIL_FROM` → stan `off`, `misconfigured` (lista błędów z nazwami zmiennych, bez wartości) albo `on`, nigdy wyjątek; test: API i migracje ruszają z błędną konfiguracją.
- [x] **Krok 3:** `createAuth(config, db)` z `better-auth/minimal`: sesja 30 dni odświeżana raz na dobę, `freshAge` 10 min, `useSecureCookies: false` z `cookiePrefix: "__Host-weatherhub"`, `disableImplicitLinking`, `transaction: true`, `disableOriginCheck: false`, `rateLimit.enabled: false` jawnie (limity mamy własne), własny logger (tylko kody). Hooki `session` i `account` usuwają IP, przeglądarkę i tokeny dostawcy, zanim trafią do zapytania (test także po drugim logowaniu). `validateSchema: false`, bo biblioteka upierałaby się przy tych kolumnach; test pozwala na brak dokładnie tych ośmiu.
- [x] **Krok 4:** własne trasy: `POST /api/auth/sign-out` i `POST /api/auth/sign-out-everywhere`; test przechodzi po wszystkich trasach biblioteki i każda inna daje 404, w tym `/verify-email` i `GET /reset-password/:token`. Test nazw ciasteczek od początku: `^__Host-weatherhub\.`, także ciasteczka stanu logowania.
- [x] **Krok 5:** `SameOriginGuard` na `/api/auth` i `/api/account`; `SessionGuard` przenosi do odpowiedzi odświeżone ciasteczko; `GET /api/account/options` → `{ password, google, github }`, `GET /api/account` → konto albo 401 `not_signed_in`. Konta wyłączone, źle skonfigurowane albo baza nie odpowiada: 503 `accounts_unavailable`, nigdy 401. Testy: każdy z tych stanów, `same-site`, obcy i brakujący `Origin` → 403.
- [x] **Krok 6:** nowe trasy obejmuje istniejący limit API, 60/min z adresu IP, niezależny od `NODE_ENV`.
- [x] **Krok 7:** pomiar pamięci procesu przed i po (112 → 121 MB po starcie, z flagami produkcyjnymi); OpenAPI, `docs/api.md`, `.env.example`, DDEV; gate, Fable, DeepSeek (raz, ręcznie), PR, CI i CodeRabbit, merge, produkcja.

## Zadanie 2: E-mail i hasło

**Gałąź:** `feat/auth-password`.

- [x] **Krok 0:** `AttemptLimiter` (okna minuta, godzina, doba; klucz IP albo e-mail małymi literami) i pole `mail: "ok" | "limited" | "failing"` w `GET /api/account/options`.
- [x] **Krok 1:** `MailService` (`nodemailer`, `MAIL_URL`; lokalnie Mailpit z DDEV): potwierdzenie adresu, reset hasła, „masz już konto”; PL i EN, tekst i prosty HTML, bez nazwy z formularza. Wysyłka nie wstrzymuje odpowiedzi; błąd w logu bez adresu i w `options.mail`, bez związku z konkretnym adresem.
- [x] **Krok 2:** limity maili w bazie (przeżywają wdrożenie), rezerwowane jednym warunkowym zapytaniem przed wysyłką: na adres 3 na godzinę i 5 na dobę, osobno dla resetu i dla reszty; łącznie 100 na dobę, z tego 40 tylko dla resetu (nie więcej niż limit pakietu z zadania 0). Klucz to HMAC adresu, nie sam adres; wiersze znikają po 24 h, a przy usunięciu konta od razu (`AccountStore.remove`, z własnym testem: ogólny test szuka w tabelach adresu i identyfikatora, więc HMAC nie znajdzie). Limit adresu nie zmienia odpowiedzi, a wyczerpana pula łączna daje `options.mail: "limited"`. Rejestracja i prośba o reset po 5/h i 10 na dobę z adresu IP (sama godzina pozwalałaby jednemu adresowi zużyć pulę wszystkich).
- [x] **Krok 3:** rejestracja, logowanie, reset i zmiana hasła. Nowa rejestracja zastępuje oczekującą dopiero po zarezerwowaniu maila. `POST /api/auth/password/confirm` z tokenem i hasłem w treści, z limitami prób logowania: sprawdzenie hasła, potwierdzenie wiersza po jego identyfikatorze, zwykłe logowanie (`verifyEmail` biblioteki potwierdza po adresie, więc mógłby trafić w nowszą rejestrację obcego); adres już potwierdzony: bez sesji. Reset wylogowuje wszystkie urządzenia i potwierdza adres (`onPasswordReset`); konto z Google ustawia hasło drogą resetu.
- [x] **Krok 4:** próby logowania: 5/min i 30/h z adresu IP, 100 nieudanych na godzinę na e-mail (reset zeruje); test przez proxy: podrobiony nagłówek nie omija limitu.
- [x] **Krok 5:** testy przejęcia: obcy rejestruje cudzy adres przed właścicielem, po nim i między rejestracją a potwierdzeniem; w żadnym nie zna hasła do potwierdzonego konta. Wyczerpany limit maili nie kasuje ważnej rejestracji, a zablokowane logowanie da się odzyskać resetem. **Konto z niepotwierdzonym adresem nigdy nie dostaje sesji** (osobny test): powrót od Google albo GitHub, także przy łączeniu, usuwa niepotwierdzone konto z tym adresem, więc z sesją straciłoby dane. Logowanie hasłem kończy zastąpioną sesję tak jak powrót od dostawcy (`endReplaced`).
- [x] **Krok 6:** najwyżej dwa skróty haseł naraz; test: 43. skrót dostaje odmowę; pomiar (nie test): 50 równoległych logowań nie przekracza limitu pamięci, a prognoza odpowiada.
- [x] **Krok 7:** sprzątanie co godzinę: wygasłe sesje i tokeny, rejestracje niepotwierdzone po 7 dniach.
- [x] **Krok 8:** dokumentacja, gate, Fable, PR, merge, produkcja.

**Podział (2026-12-24):** dwa PR-y: najpierw API (`feat/auth-password`), potem strony (`sign-up`, `confirm`, `forgot`, `new-password`), formularz na stronie logowania, hasło na stronie konta, polityka prywatności i e2e z podstawionym serwerem poczty.

**Ustalone przy budowie:** trasy `POST /api/auth/password/{sign-up,confirm,sign-in,forgot,reset}`, każda 204. Hasło zmienia się tylko linkiem z maila, tak samo ustawia się pierwsze hasło na koncie z Google albo GitHub: osobnej trasy „zmień hasło” nie ma. Reset nie loguje: potem trzeba podać nowe hasło. Logowanie na konto z niepotwierdzonym adresem dostaje tę samą odpowiedź co złe hasło: inaczej para „rejestracja, potem logowanie” mówiłaby, czy adres ma konto. Nowego linku logowanie nie wysyła, bo zdradzałby to każdy wspólny limit maili; nowy przychodzi po ponownej rejestracji albo po „nie pamiętam hasła”. Reset oczekującej rejestracji zastępuje nazwę częścią adresu przed `@`, bo wpisać ją mógł obcy. Z puli 100 maili na dobę rejestracje mają najwyżej 60; usunięcie konta zeruje HMAC adresu w liczniku, ale mail dalej liczy się w puli. Token resetu leży w bazie jako skrót (`verification.storeIdentifier: 'hashed'`). `MAIL_URL` to `sendmail:/usr/sbin/sendmail` albo `smtp://…`. Pamięć z flagami z produkcji: 122 MB w spoczynku, 195 MB przy 50 logowaniach naraz (dwa skróty po 32 MB), prognoza odpowiada w 3–4 ms, 8 z 50 dostaje 503.

## Zadanie 3: Google i GitHub

**Gałąź:** `feat/auth-social`.

- [x] **Krok 1:** własne `getUserInfo` obu dostawców: niepotwierdzony adres albo jego brak kończy logowanie bez żadnego wiersza w bazie; potwierdzony usuwa oczekującą rejestrację hasłem z tym adresem (tylko wiersz z `email_verified = false`, adres małymi literami), zanim biblioteka szuka konta. `disableIdTokenSignIn: true`, bo logowanie samym `idToken` omija `state`; testy obu.
- [x] **Krok 2:** logowanie, start tylko przez POST za `SameOriginGuard`, powrót przez `callbackOAuth` z `asResponse: true` (biblioteka kończy go rzuconym przekierowaniem; przenosimy `Location` i każde `Set-Cookie`); pierwszy raz zakłada konto. `GET /api/account` ze starą sesją w trakcie logowania kasuje też ciasteczko stanu: strona pokazuje „spróbuj ponownie”. `users.image` nie dostaje adresu zdjęcia od dostawcy; testy z podstawionymi odpowiedziami dostawców: zły `state`, odmowa użytkownika, brak e-maila, e-mail niepotwierdzony.
- [x] **Krok 3:** adres zajęty przez inne konto: powrót na stronę logowania z wyjaśnieniem (kod błędu, nigdy tekst dostawcy); łączenie i odłączanie w ustawieniach po świeżym logowaniu, nigdy ostatniej metody; łączenie z innym adresem e-mail kończy się zrozumiałym komunikatem.
- [x] **Krok 4:** zdjęcie: tabela `user_avatars`, pobranie 96 px tylko z `lh3.googleusercontent.com` i `avatars.githubusercontent.com`, bez przekierowań, z limitem czasu i 100 KB liczonymi w strumieniu, typ sprawdzony po zawartości; `GET /api/account/avatar` tylko dla właściciela, z `nosniff` i `Cross-Origin-Resource-Policy: same-origin`. Błąd pobrania nie przerywa logowania. Klucz obcy z kaskadą i zdjęcie w eksporcie.
- [x] **Krok 5:** dokumentacja (też instrukcja zakładania klientów), gate, Fable, PR, merge, produkcja.

**Ustalone przy budowie:** zdjęcie należy do dostawcy, od którego przyszło pierwsze, i znika razem z nim; pobieramy je przy każdym logowaniu. Trasy: `POST /api/auth/sign-in/:provider` i `POST /api/account/sign-in-methods/:provider` z `{ lang }` → `{ url }`; `GET /api/account/sign-in-methods`; `DELETE /api/account/sign-in-methods/:provider` (409 `last_sign_in_method`). `last_sign_in_method` liczy tylko metody, które teraz działają. Powrót na naszą stronę (poza limitem zapytań i wyłączonymi kontami albo dostawcą): `/{lang}/account/` (po łączeniu `?linked=…`) albo strona startu z `?error=` z listy `SIGN_IN_ERRORS` w `packages/shared/src/sign-in.ts` (bez Zoda, dla frontu); po 15 s zawsze strona logowania z `failed`, także przy łączeniu, i nic się już nie zapisuje. Bez weryfikacji marki okno Google pokazuje domenę zamiast nazwy aplikacji, a zweryfikować jej nie możemy, bo domena nadrzędna nie jest nasza; do samego logowania weryfikacja nie jest potrzebna.

## Zadanie 4: Dane konta

**Gałąź:** `feat/account-data`.

**Interfejsy** (`packages/shared/src/account.ts`): `savedPlaceSchema`, `accountSettingsSchema`, `accountDataSchema` = `{ accountId, version, places, settings | null, saves }`, `accountSaveSchema` (to samo z `saveId` zamiast `saves`), `accountSavedSchema` = `{ version }`, a w `account-data.ts` (bez Zoda, dla frontu) `mergePlaces(base, local, remote): { places, dropped }`, `mergeSettings(base, local, remote)`. Front korzysta z tego samego typu miejsca co API.

- [x] **Krok 1:** `mergePlaces` i `mergeSettings` z testami: gość i konto, dodanie i usunięcie po obu stronach, to samo miejsce z różnymi nazwami, ponad 20.
- [x] **Krok 2:** tabela `account_data` (jeden wiersz na konto); `GET` i `PUT /api/account/data` z `accountId` i `version`. Inne konto: 409 `account_mismatch`; inna wersja: 409 `version_conflict` z aktualnymi danymi; zapis warunkowy w jednym zapytaniu, także pierwszy zapis z dwóch urządzeń naraz. Każdy zapis ma `saveId` nadany przez urządzenie, a `GET` i 409 niosą `saves`: identyfikatory ostatnich 20 zapisów (po uwadze CodeRabbita w PR #80).
- [x] **Krok 3:** `GET /api/account/export` (plik JSON: profil, metody logowania, sesje, miejsca, ustawienia), `DELETE /api/account?accountId=…` po świeżym logowaniu (inaczej 403 `session_not_fresh`; `accountId`, żeby karta z innym kontem nie usunęła cudzego), wylogowanie wszędzie; test: po usunięciu w żadnej tabeli nie zostaje nic tej osoby, także tokeny resetu w `auth_verifications` (nie mają klucza obcego) i liczniki maili.
- [x] **Krok 4:** dokumentacja, gate, Fable, PR, merge, produkcja.

## Zadanie 5: Strony logowania

**Gałąź:** `feat/web-sign-in`.

- [x] **Krok 1:** flaga `runtimeConfig.public.accounts` (domyślnie wyłączona: bez przycisku i linków; w e2e włączona, jeden test z wyłączoną); `stores/account.ts`, `utils/api.ts` (`apiSend`, odpowiedź HTML z zapory to osobny błąd). Znacznik `weatherhub:account:v1`: identyfikator konta, wersja i ostatnia wspólna kopia listy i ustawień; bez niego żadnego zapytania o konto (test e2e liczy zapytania gościa), a `/api/account/options` tylko na stronach `/account/*`.
- [x] **Krok 2:** strony `/account/sign-in`, `/account/sign-up`, `/account/forgot`, `/account/new-password`, `/account/confirm` (`noindex`; token znika z adresu po odczytaniu): etykiety, `autocomplete`, błędy przy polach (fokus idzie na pierwsze z nich, więc bez podsumowania), pokazywanie hasła, menedżery haseł działają; komunikat, gdy poczta nie działa. Strona logowania pokazuje `?error=` także osobie już zalogowanej (łączenie po 15 s kończy się tam).
- [x] **Krok 3:** przycisk konta w nagłówku (44 px, zdjęcie albo inicjały, także gdy zdjęcie się nie wczyta, to samo miejsce w obu stanach, bez przesunięć od 320 px).
- [x] **Krok 4:** polityka prywatności PL i EN: co zapisujemy, po co, jak długo, liczniki maili, kopie zapasowe, Google i GitHub, ciasteczka, usunięcie i eksport; HSTS na rok. **Oba przed włączeniem kont.** Przed włączeniem (zadanie 7) zostaje: 28 dni kopii zapasowych i nowa data w `privacy.vue`.
- [x] **Krok 5:** Storybook, axe, klawiatura, zrzuty dla Łukasza do wglądu; gate, Fable, PR, merge, produkcja.

**Podział (2026-12-24):** zadanie 2 czeka na zgodę na `nodemailer` i próbę na serwerze, więc pierwszy PR ma logowanie przez Google i GitHub (`/account/sign-in`), stronę konta z samym profilem, przycisk, politykę prywatności i HSTS. Strony z hasłem (`sign-up`, `forgot`, `reset`, `verify`) i formularz na stronie logowania powstają razem z zadaniem 2. Wtedy trzeba też doprecyzować w polityce „ostatnie użycie każdego sposobu logowania”: dla hasła `updated_at` to data jego zmiany, nie logowania.

**Ustalone przy budowie:** flaga to `NUXT_PUBLIC_ACCOUNTS=true` przy budowaniu; chowa przycisk i zmienia tekst prywatności, a strony `/account/*` są zawsze (próba w zadaniu 7). Znacznik ma na razie samo `id`; kopię wspólną i wersję dodaje zadanie 6. Odpowiedź „kto jest zalogowany” sprzed zmiany znacznika w innej karcie jest odrzucana i pytamy jeszcze raz. Chromium przyjmuje ciasteczka `__Host-` na `http://127.0.0.1`, więc e2e nie potrzebują https.

## Zadanie 6: Strona konta i synchronizacja

**Gałąź:** `feat/web-account`.

- [x] **Krok 1** (ustawienie hasła dochodzi z zadaniem 2)**:** `/account`: profil, metody logowania (połącz, odłącz, ustaw hasło), eksport, wyloguj, wyloguj wszędzie, usuń konto z potwierdzeniem; prośba o ponowne logowanie, gdy sesja nie jest świeża. `?linked=` w adresie nie jest dowodem (karta mogła zmienić konto): metody czytamy z API. Przy odłączeniu dostawcy podpowiedź „wyloguj wszędzie”, bo sesje założone przez niego trwają. Usunięcie bez odpowiedzi (503, brak sieci) nie jest ani udane, ani nieudane: strona mówi, że wynik jest nieznany, i pozwala spróbować ponownie. Samo 401 nie dowodzi usunięcia, bo sesję mogło zakończyć „wyloguj wszędzie” na innym urządzeniu.
- [x] **Krok 2:** `useAccountSync`: scalenie przy pierwszym logowaniu z informacją, ile miejsc doszło i ile się nie zmieściło; potem zapis po każdej zmianie, odczyt przy starcie i powrocie do karty; bez sieci zmiany czekają. **Reguła wspólnej listy** (zgubiona odpowiedź na zapis nie może przywrócić miejsca usuniętego później gdzie indziej): po każdym odczycie albo 409 front najpierw sprawdza `saves`, potem łączy, zapisuje połączoną listę u siebie i w tym samym kroku przyjmuje za wspólną listę z konta, z którą łączył. Potwierdzony zapis (200 albo własny `saveId` w `saves`) przesuwa wspólną listę na wysłaną treść. Zapis bez odpowiedzi (`saveId`, wersja, treść) trafia do znacznika przed wysłaniem i zostaje tam, dopóki wersja konta nie przekroczy jego wersji; dopiero wtedy brak `saveId` w `saves` znaczy, że nie doszedł (baza może dokończyć zapis po naszym 503). Wersja niższa niż znana, czyli baza z kopii bez zakończonych sesji, oznacza pustą wspólną listę. Test: losowe przebiegi dwóch urządzeń ze zgubionymi odpowiedziami, spóźnionymi zapisami i konfliktami; na końcu obie listy równe i bez błędnego miejsca. `stores/places.ts` czyta `localStorage` przed każdą zmianą i po `pageshow`, a każda runda synchronizacji (odczyt, zapis, znacznik) bierze `navigator.locks` tylko na swój czas; bez tego API działa bez blokady.
- [x] **Krok 3:** (odczyt danych konta po powrocie do karty sprawdza też, czyje to konto: gdy inna karta zalogowała kogoś innego i zamknięto ją, zanim zapisała znacznik, ta karta nie dowie się o tym inaczej; znacznik też czytamy ponownie po `pageshow` z pamięci przeglądarki, bo zamrożona karta nie dostaje zdarzeń `storage`) wylogowanie i 401 `not_signed_in`: lista i ostatnie miejsce znikają, jednostki i motyw zostają. Inny identyfikator konta: najpierw czyszczenie (lista, dopiero potem znacznik), potem dane z konta, bez scalania. Znacznik bez wspólnej kopii oznacza przerwane czyszczenie: też dane z konta. 403, 404, 429, 5xx, brak sieci i odpowiedź zapory nikogo nie wylogowują. Jeśli przy 401 czekały niewysłane zmiany, użytkownik widzi, że nie zdążyły się zapisać (bez wymieniania ich, bo przy urządzeniu może być już ktoś inny); nie zostają w przeglądarce, bo sesję mógł zakończyć właściciel zgubionego urządzenia. Nieudane wylogowanie mówi, że się nie udało.
- [x] **Krok 4** (rejestracja z mailem dochodzi z zadaniem 2)**:** e2e z prawdziwym API i bazą: rejestracja z mailem, dwa urządzenia, konflikt, wylogowanie, usunięcie konta, osoba B po wygasłej sesji A, dwie karty z dwoma kontami, usunięte miejsce nie wraca z nieświeżej karty.
- [x] **Krok 5:** gate, Fable, PR, merge, produkcja.

**Ustalone przy budowie:** reguły są w `utils/account-sync.ts` (czyste funkcje), stan w `stores/account-sync.ts` i `stores/account.ts`; znacznik to `{ id, copy }`, a `copy: null` oznacza przerwane czyszczenie. Naraz czeka najwyżej jeden zapis bez odpowiedzi i jest powtarzany bez zmian. Zapis idzie sekundę po zmianie i od razu, gdy karta się chowa; odczyt przy starcie i po powrocie do karty, jeśli ostatni był ponad 30 sekund temu; po błędzie kolejna próba po minucie albo po `Retry-After`. Po recenzji Fable: odpowiedź na zapis bez nowej wersji liczy się jak brak odpowiedzi; zapis zatrzymany przez zaporę za pierwszym razem nie blokuje następnych; wylogowanie, przy którym przepadłyby zmiany, najpierw pyta; na blokadę karta czeka najwyżej 10 sekund (uśpiona karta w iOS może jej nie oddać). Eksport pobiera skrypt strony, żeby błąd dało się pokazać. Potwierdzenie usunięcia to nowy komponent `UiConfirm`. Informacja o scaleniu i o utraconych zmianach jest na każdej stronie, dopóki ktoś jej nie zamknie. Po recenzji CodeRabbita: usunięcie konta, połączenie i odłączenie sposobu logowania oraz „wyloguj wszędzie” niosą identyfikator konta ze strony, a API odmawia (409 `account_mismatch`), gdy w tej przeglądarce jest już zalogowany ktoś inny; eksport jest sprawdzany tak samo przed zapisaniem pliku. Za udane wylogowanie i usunięcie liczy się tylko odpowiedź 204.

## Zadanie 7: Włączenie i wydanie `v2.4.0`

- [x] **Krok 0 (zgoda Łukasza 2026-12-25, osobny PR, warunek włączenia kont):** produkcja przechodzi na rozwiązanie sprawdzone w zadaniu 0: przekaźnik w Node uruchamiany przez LiteSpeed w katalogu `api/` strony i API na gnieździe uniksowym (`main.ts`, uprawnienia i sprzątanie pliku gniazda, wiersz „Listening on…”, na który czekają `ensure-api.sh` i `ci.yml`), `client-ip.ts` (na gnieździe nie ma adresu połączenia, więc bez zmiany wszyscy wpadliby w jeden wspólny limit), `.htaccess`, `remote.sh` (zabija stary przekaźnik, gdy zmienił się jego plik), `smoke.sh` i `docs/deployment.md`, z powrotem do portu jedną zmianą. O tym, czy wydanie słucha na gnieździe, czy na porcie, mówi samo wydanie (`web/api/.htaccess`), więc wycofanie do starszego wydania samo wraca do portu. Przekaźnik instaluje `install-server.sh` (i on zabija stary proces), a nie wdrożenie z CI.
- [x] **Krok 1:** przegląd bezpieczeństwa całości, zanim ktokolwiek założy konto. Fable (2026-12-25): jedna ważna luka i cztery drobne, poprawione w PR #87 razem z uwagami CodeRabbita. DeepSeek nie sprawdził całości (brak środków na koncie); można go uruchomić później.
- [x] **Krok 2 (zgoda Łukasza 2026-12-25):** sekrety są w `shared/.env` na serwerze, konta włączone w API o 15:08 UTC, publicznie od PR #88 (wdrożony 2026-12-25). Próba na żywej stronie: Google ze zdjęciem, dołączenie GitHuba, synchronizacja po wylogowaniu i zalogowaniu, rejestracja z mailem i potwierdzeniem, mail „konto już istnieje”, nowe hasło z maila, wylogowanie, pobranie danych i usunięcie konta (204 dochodzi do przeglądarki jako 204, w bazie nic nie zostaje). Maile trafiają do odebranych. Nie sprawdzone: czy limit czasu potrafi zabić zawieszony `sendmail`, który zmienia użytkownika. Aplikacja Google jest opublikowana („W wersji produkcyjnej”); logowania drugim kontem Google nie próbowaliśmy. Awaryjnie: wyłączamy dostawców i `MAIL_*` w `shared/.env` (zostają `APP_ORIGIN` i `AUTH_SECRET`). Nie wracamy do wydania sprzed kont, ani `remote.sh rollback`, ani cofnięciem PR-a (jego polityka mówi „bez kont”, a dane zostają w bazie): poprawiamy nowym wydaniem.
- [x] **Krok 3:** `smoke.sh` sprawdza nazwę ciasteczka od początku (`__Host-`), `Secure`, `HttpOnly`, `no-store` i `accounts` w `/api/status` (PR #87). Od włączenia kont wymaga `accounts: on`. Po wpisaniu sekretów uruchomić go ręcznie, zanim ruszy jakiekolwiek wdrożenie.
- [x] **Krok 4:** audyt dostępności, Lighthouse, README, `docs/accessibility.md`, wersje, `master-plan.md`.
- [x] **Krok 5:** gate, PR, merge, tag i GitHub Release (PR #89, `v2.4.0`, 2026-12-25).

## Zadanie 8: Wzmocnienie logowania i wydanie `v2.4.1`

Zgoda Łukasza z 2026-12-25 po pytaniu, czy zabezpieczenia są zgodne ze standardami: trzy poprawki i przegląd według OWASP ASVS 5.0 (rozdziały 3, 6 i 7). Minimum hasła zostaje na 10 znakach, hosting się nie zmienia.

- [x] **Krok 1, hasła:** odmowa haseł łatwych do odgadnięcia (10 000 najpopularniejszych, nazwa strony, imię i adres), scrypt według OWASP (N=2^14, r=8, p=5: 16 MB zamiast 32) bez nowych paczek, stare skróty działają i odnawiają się przy logowaniu, mail do właściciela po ustawieniu nowego hasła.
- [x] **Krok 2, nagłówki:** CSP ze skrótami skryptów liczonymi przy pakowaniu, `Permissions-Policy`, `Cross-Origin-Opener-Policy`; testy w przeglądarce działają pod tą samą polityką, `smoke.sh` sprawdza ją po wdrożeniu.
- [x] **Krok 3:** `docs/security.md` z tym, co jest, i z listą świadomych braków.
- [x] **Krok 4:** gate, Fable, PR, merge, produkcja, tag i GitHub Release `v2.4.1` (2026-12-25).

## Zadanie 9: Boty, wycieki haseł i paczki, wydanie `v2.4.2`

Zgoda Łukasza z 2026-12-25 na cztery punkty po przeglądzie zaleceń OWASP, pnpm i GitHuba. Bez captchy i bez nowych paczek; dużego ataku DDoS aplikacja nie zatrzyma, to zadanie hostingu.

- [x] **Krok 1, wycieki:** nowe hasło sprawdzane w Have I Been Pwned (wychodzi 5 z 40 znaków skrótu); bez odpowiedzi hasło przechodzi; limit 10 zapytań na minutę i 30 na godzinę na klienta.
- [x] **Krok 2, boty:** ukryte pole-pułapka w rejestracji i w prośbie o nowe hasło; wypełnione dostaje zwykłą odpowiedź i nic się nie dzieje.
- [x] **Krok 3, paczki:** 7 dni czekania na nowe wersje, bez skryptów instalacyjnych i bez źródeł spoza npm (`pnpm-workspace.yaml`).
- [x] **Krok 4, repo na GitHubie:** wykrywanie kluczy z blokadą wypychania, alerty o paczkach, CodeQL, prywatne zgłoszenia luk (`.github/SECURITY.md`).
- [x] **Krok 5:** gate, Fable, PR, merge, produkcja, tag i GitHub Release `v2.4.2` (PR #91, 2026-12-25).

## Poza zakresem

Passkeys, logowanie dwuskładnikowe, zmiana adresu e-mail, wgrywanie zdjęć, profile aktywności i alerty. Większe braki wobec ASVS są na liście w `docs/security.md`; decyduje o nich Łukasz.
