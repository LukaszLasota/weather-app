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

Monorepo pnpm (`apps/*`, `packages/*`). Komendy z katalogu głównego:

| Cel | Komenda | Uwaga |
|---|---|---|
| Instalacja | `pnpm install` | zmienia `node_modules`, więc najpierw zapytaj; pnpm sam dobiera wersję z `packageManager` |
| Lint | `pnpm lint` | `eslint . --max-warnings 0`, bez `--fix`; ostrzeżenie też wywala lint |
| Skrypty paczek | `pnpm check:workspace` | każda paczka z globów w `pnpm-workspace.yaml` musi mieć `type-check`, `test` i `build` (`pnpm -r` pomija paczki bez skryptu) |
| Type-check | `pnpm type-check` | najpierw build `packages/shared`, potem `tsc --noEmit` / `nuxt typecheck` w każdej paczce |
| Testy | `pnpm test` | Vitest w każdej paczce, bez bazy |
| Testy z bazą | `ddev exec pnpm test:int` | `*.int-spec.ts` w `apps/api`; w CI z usługą MariaDB 10.6 |
| Pokrycie | `pnpm test:coverage` | `test` każdej paczki z `--coverage` (`@vitest/coverage-v8`), raport w `<paczka>/coverage/`; bez progu do etapu 1 |
| Testy skryptów repo | `pnpm test:scripts` | `node --test scripts/**/*.test.mjs` w bashu z `failglob` (błąd, gdy testy znikną); review DeepSeek i skrypty CI |
| Build | `pnpm build` | w kolejności zależności (`packages/shared` przed aplikacjami) |
| Format | `pnpm format` / `pnpm format:check` | Prettier; `format` modyfikuje pliki, Markdown pomijany |
| Jedna paczka | `pnpm --filter @weatherhub/shared test` | |

## Weryfikacja przed commitem

`pnpm check:workspace`, `pnpm lint`, `pnpm format:check`, `pnpm type-check`, `pnpm test:coverage`, `pnpm build`,
`pnpm test:scripts` i `pnpm audit --audit-level=high` (lista w `.ai/agentic.config.json`; CI robi to samo, a do tego
`pnpm --filter @weatherhub/api test:int` z MariaDB i start API z `dist`; lokalnie: `ddev exec pnpm test:int`),
a przy zmianach w interfejsie także ręczne sprawdzenie w przeglądarce ścieżki, której dotyczy zmiana. Wynik raportuj
zgodnie z prawdą: jeśli czegoś nie uruchomiłeś, napisz to.

## CI

`.github/workflows/ci.yml` na każdym PR i pushu na `main`: joby `lint` (`pnpm check:workspace`, `pnpm lint`,
`pnpm format:check`, `pnpm type-check`), `unit` (`pnpm test:coverage`, `pnpm --filter @weatherhub/api test:int` z usługą
MariaDB 10.6, testy skryptów repo, raport pokrycia jako artefakt), `build` (z próbą startu API z `dist`) i `audit` (`pnpm audit --audit-level=high`). Przygotowanie jobów w `.github/actions/setup`: pnpm
i Node zawsze, cache i `pnpm install --frozen-lockfile` tylko przy `install: 'true'` (domyślnie; `audit` czyta sam
lockfile). Nowsze pushe przerywają starsze przebiegi tylko w PR-ach; push na `main` ma własną grupę `concurrency` (po SHA),
bo przy wspólnej grupie GitHub anuluje oczekujący przebieg, gdy w kolejce stanie trzeci, i commit nie dostałby wyniku.
Akcje przypięte do SHA commitu, z wersją w komentarzu.

- `pnpm test:scripts` (lokalnie i w CI) rozwija glob w bashu z `failglob`: gdy pliki testów znikną, kończy się błędem
  (sam `node --test` z globem bez dopasowań kończy się kodem 0).
- `pnpm check:workspace` zgłasza też folder w `apps/*` lub `packages/*` bez `package.json` (pnpm by go pominął).
- Czerwony `audit` bez zmian w zależnościach: sprawdź log. Błąd zapytania do rejestru npm (awaria) to nie podatność,
  wystarczy ponowić job; prawdziwa podatność wymaga aktualizacji albo świadomego wyjątku (`auditConfig.ignoreGhsas`).

## Pułapki

- Środowisko: WSL2, DDEV v1.25.6, Docker 29, Node 24.15+, pnpm 10. Docelowo całość lokalnie w DDEV, produkcja na cyber_Folks.
- Wersje `typescript`, `vitest` i `@vitest/coverage-v8` są w `catalog:` w `pnpm-workspace.yaml`; nowe paczki wpisują
  `"vitest": "catalog:"` itd. `vitest` i `@vitest/coverage-v8` muszą mieć dokładnie tę samą wersję.
- `pnpm-workspace.yaml` ma `injectWorkspacePackages: true` (wymóg `pnpm deploy` w pnpm 10). Ustawienia pnpm trzymamy tam, nie w `.npmrc` (npm ostrzega o nieznanych kluczach).
- `@weatherhub/shared` eksportuje `dist/`. Zwykły `pnpm install` (z devDependencies) buduje go skryptem `prepare`
  w głównym `package.json`; po zmianie w `packages/shared` przed testami lub dev serverem aplikacji odpal
  `pnpm --filter @weatherhub/shared build` (`pnpm type-check` robi to sam).
  - `prepare` nie siedzi w samej paczce, bo `pnpm deploy` uruchamia `prepare` paczki w katalogu docelowym, gdzie nie ma `tsconfig`.
  - `pnpm install --prod` w katalogu głównym się wywróci (`tsc: not found`). Produkcja idzie przez
    `pnpm --filter <paczka> deploy --prod` (zadanie 9), które głównego `prepare` nie uruchamia.
- TypeScript 6.0: `types` domyślnie puste (w `tsconfig.base.json` jawnie `[]`), więc typy Node itp. dodaje się per paczka.
- Importy względne w paczkach Node z rozszerzeniem `.js` (`moduleResolution: NodeNext`).

## Stara wersja (v1, tag `v1`)

Kod v1 zniknął z `main`; poniższe dotyczy tylko pracy na tagu `v1` (`npm ci`, `npm run dev`).

- Brak `.env` oznacza, że nie działa Firebase ani OWM. Nie twórz go sam i nie pytaj o wartości kluczy w czacie:
  poproś użytkownika, żeby uzupełnił plik.
- Klucz OWM i config Firebase lądują w bundlu, więc nie są sekretem. Mimo to nigdy ich nie commituj.
- Trasa `/:cityName` łapie każdy URL, więc nowe trasy statyczne trzeba dodać przed nią.
- `AuthModal` jest zawsze zamontowany (teleport w `AppHeader`): globalne listenery działają, także gdy modal jest zamknięty.
- `vite.config.ts` → `css.preprocessorOptions.scss.additionalData` wstrzykuje `main.scss` do każdego `<style lang="scss">`.
- `localStorage['userCities']` jest wspólny dla wszystkich kont w tej samej przeglądarce.
