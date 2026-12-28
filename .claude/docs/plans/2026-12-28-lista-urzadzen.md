# Lista zalogowanych urządzeń (wydanie `v2.6.0`)

Zgoda: 2026-12-28, bez pytania o każdy PR, scalenie i wdrożenie z migracją bazy.

## Decyzje

- Karta „Zalogowane urządzenia” na stronie konta: nazwa, kiedy zalogowano, ostatnie użycie z dokładnością do doby, znak „to urządzenie”, przycisk „Wyloguj” przy pozostałych. To urządzenie wylogowuje się jak dotąd, bo wtedy najpierw zapisują się jego ostatnie zmiany.
- Zapisujemy tylko ogólną nazwę, np. „Chrome, Windows”: bez wersji, modelu, pełnego opisu przeglądarki i adresu IP. Nazwa pochodzi ze stałej listy w `apps/api/src/http/device.ts`.
- Sesje sprzed wydania mają „Nieznane urządzenie” do pierwszego przedłużenia (najwyżej doba od następnej wizyty).
- API oddaje identyfikator sesji, nigdy jej klucz. Identyfikator idzie w treści zapytania, a nie w adresie, więc nie trafia do logu serwera WWW.
- Bez świeżego logowania, tak jak „Wyloguj wszędzie”: wylogowanie obcego urządzenia ma być szybkie. To świadome odstępstwo od ASVS 7.5.2, zapisane w `docs/security.md`.

## Zadania

- [x] **PR 1, API** (`feat/account-devices`): kolumna `sessions.device` (migracja `0011`), `GET /api/account/sessions`, `POST /api/account/sessions/end`, nazwa w eksporcie, polityka prywatności (od tego wdrożenia nazwa się zapisuje), testy, `docs/api.md`.
- [x] **PR 2, strona i wydanie** (`feat/account-devices-page`): karta po polsku i angielsku, testy z klawiaturą i dwiema przeglądarkami, dokumenty, wersja 2.6.0, tag i Release.

## Poza zakresem

Klucze dostępu (passkeys), drugi składnik, najdłuższy czas życia używanej sesji, mail o nowym logowaniu.
