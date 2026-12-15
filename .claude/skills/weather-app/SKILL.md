---
name: weather-app
description: Use when working in the weather-app repo (legacy Vue 3 + Firebase + OpenWeatherMap SPA, being rebuilt as WeatherHub with Nuxt, a NestJS API, MySQL/MariaDB and Open-Meteo) - planning, analysing code, refactoring, adding features, or preparing a commit or PR.
---

# Weather App: praca nad repo

## Kolejność przed każdą zmianą

1. Przeczytaj `.claude/docs/master-plan.md` (cel, decyzje, etapy), `.claude/docs/open-questions.md` (co jest jeszcze
   otwarte) i, przy pracy na starym kodzie, `.claude/docs/project-overview.md` (architektura v1, znane błędy).
2. Jeśli zadanie zależy od pytania, które w `open-questions.md` ma status „otwarte”, zadaj o nie jedno pytanie.
3. Opisz w 1–3 zdaniach, co zmienisz i w których plikach, i poczekaj na zgodę.
4. Po zgodzie: branch z `main`, zmiana, weryfikacja (niżej), krótki raport z wynikiem.
5. Gdy zapadnie decyzja albo zmieni się architektura, zaktualizuj odpowiedni plik w `.claude/docs/` (też po zgodzie).

## Komendy

| Cel | Komenda | Uwaga |
|---|---|---|
| Instalacja | `npm ci` | zmienia `node_modules`, więc najpierw zapytaj |
| Dev server | `npm run dev` | wymaga `.env` (lista zmiennych w README) |
| Type-check | `npm run type-check` | |
| Build | `npm run build` | type-check + vite build |
| Lint | `npm run lint` | **ma `--fix`, modyfikuje pliki** |
| Format | `npm run format` | prettier `--write src/`, modyfikuje pliki |

## Weryfikacja przed commitem

`npm run type-check`, `npm run build` i lint (nie odpalaj lint z `--fix` bez zgody), testy, gdy będą,
a do tego ręczne sprawdzenie w przeglądarce ścieżki, której dotyczy zmiana. Wynik raportuj zgodnie z prawdą:
jeśli czegoś nie uruchomiłeś, napisz to.

## Pułapki

- Środowisko: WSL2, DDEV v1.25.6, Docker 29, pnpm 10. Docelowo całość lokalnie w DDEV, produkcja na cyber_Folks.
  Do czasu postawienia nowego stacku powyższe komendy npm dotyczą starej wersji (v1).

- Brak `.env` oznacza, że nie działa Firebase ani OWM. Nie twórz go sam i nie pytaj o wartości kluczy w czacie:
  poproś użytkownika, żeby uzupełnił plik.
- Klucz OWM i config Firebase lądują w bundlu, więc nie są sekretem. Mimo to nigdy ich nie commituj.
- Trasa `/:cityName` łapie każdy URL, więc nowe trasy statyczne trzeba dodać przed nią.
- `AuthModal` jest zawsze zamontowany (teleport w `AppHeader`): globalne listenery działają, także gdy modal jest zamknięty.
- `vite.config.ts` → `css.preprocessorOptions.scss.additionalData` wstrzykuje `main.scss` do każdego `<style lang="scss">`.
- `localStorage['userCities']` jest wspólny dla wszystkich kont w tej samej przeglądarce.
- Kod miesza Options API z TS. Nowy kod pisz w `<script setup lang="ts">` dopiero wtedy, gdy refaktor zostanie
  zaakceptowany; do tego czasu trzymaj się stylu pliku, który edytujesz.
