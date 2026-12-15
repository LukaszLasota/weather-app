# Etap 0: Fundamenty — plan wdrożenia

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Cel:** monorepo WeatherHub ze szkieletem frontu (Nuxt) i API (NestJS + MariaDB/MySQL), które przechodzi CI i działa na cyber_Folks.

**Architektura:** pnpm workspaces: `apps/web` (Nuxt 4, budowany statycznie), `apps/api` (NestJS, jedyny proces Node na produkcji), `packages/shared` (wspólne typy). Jedyna funkcja szkieletu to `GET /api/health` i strona startowa, która pokazuje jego wynik. Dzięki temu każdy element łańcucha (DDEV, CI, deploy, proxy `/api`, baza) jest sprawdzony, zanim w etapie 1 dojdą prawdziwe dane.

**Stos:** Node 24.15+, pnpm 10 (corepack), TypeScript 6.0.x, Nuxt 4.7, NestJS 12, Drizzle 0.45 + `mysql2`, Tailwind 4.3 (`@tailwindcss/vite`), Vitest 5, ESLint 10 + Prettier 3, GitHub Actions, DDEV.

**Spec:** [../master-plan.md](../master-plan.md) (wiersz „0 Fundamenty”, sekcje „Decyzje podjęte”, „Zasady projektu”, „Architektura”, „Ustalenia techniczne”). Makiety: https://claude.ai/artifact/DUydnHSwC4VsaMcYJzQ6kp (zaakceptowane 2026-12-15).

## Global Constraints

- Node 24 (build Nuxta wymaga ≥ 24.15): `engines.node` = `>=24.15.0`, `.node-version` = `24`.
- TypeScript 6.0.x w całym monorepo (vue-tsc i NestJS nie obsługują jeszcze TS 7). typescript-eslint 8.76 wspiera `<6.1.0`.
- Nuxt 4 (stabilny), budowany statycznie (`nuxt generate`, dynamiczne strony przez `200.html` i regułę w `.htaccess`).
- Baza MySQL/MariaDB przez Drizzle (sterownik `mysql2`). Lokalnie w DDEV ten sam silnik i wersja co na produkcji.
- Adres API taki sam jak frontu (`/api` za proxy): brak CORS.
- Bez kont w zewnętrznych usługach (wyjątki: hosting cyber_Folks, później klienci OAuth Google i GitHub).
- Każda zmiana na nowej gałęzi z `main`, merge przez pull request. Commit i PR dopiero po lokalnym `lint` + `type-check` + `build` + testach.
- Kod, komentarze, commity i opisy PR po angielsku. Rozmowa i dokumenty w `.claude/` po polsku.
- Hasła i klucze nigdy w repo. `.env` i `.claude/settings.local.json` w `.gitignore`. Sekrety deployu tylko w GitHub Secrets (wpisuje Łukasz).
- Przed każdą akcją, która coś zmienia (instalacja, branch, commit, push, tag), Claude pyta o zgodę.

## Decyzje Claude'a w tym planie (do korekty)

- pnpm **10.34** przez `packageManager` (corepack), nie 12: znany stos, aktualizacja osobnym PR-em później.
- Vitest także w API (zamiast domyślnego Jesta w NestJS): jeden runner w całym repo. NestJS wymaga wtedy `unplugin-swc`, bo esbuild nie emituje metadanych dekoratorów.
- ESLint 10 (flat config): `@nuxt/eslint` w `apps/web`, `typescript-eslint` w `apps/api` i `packages/shared`. Formatowanie: Prettier 3 (był już w v1).
- Nazwy paczek: `@weatherhub/web`, `@weatherhub/api`, `@weatherhub/shared`. API lokalnie na porcie 3001, Nuxt dev na 3000.
- Pliki v1 znikają z `main` w zadaniu 3. Zostają pod tagiem `v1` i działają dalej na vot.pl do wydania po etapie 3.
- Teksty szkieletu po polsku, na sztywno. i18n, Pinia, Reka UI, Storybook i Playwright wchodzą w etapie 2, gdy będą potrzebne.
- Biblioteka do schematów walidacji w `packages/shared`: wybór w etapie 1 (w etapie 0 nic nie walidujemy poza zmiennymi środowiskowymi).
- Migracje Drizzle (`drizzle-kit`): w etapie 1, razem z pierwszą tabelą.
- Baza w DDEV i CI tymczasowo **MariaDB 10.11** (LTS), dopóki support nie poda silnika i wersji (A2). Przy pustej bazie korekta to jedna linia w `.ddev/config.yaml` i `ci.yml` plus `ddev delete`.
- Testy integracyjne (z prawdziwą bazą) mają osobny skrypt `test:int` i pliki `*.int-spec.ts`. `pnpm test` działa bez bazy; `test:int` uruchamiamy w DDEV i w CI.
- Review, testy i PR-y: skille Open Mercato (`om-code-review`, `om-check-and-commit`, `om-open-pr`), z zasadą „pytaj przed commitem, pushem i PR-em” nadpisującą ich tryb autonomiczny (zadanie 2).

## Review Focus

1. **Baza niedostępna:** `/api/health` zwraca 503 z `status: "degraded"`, a nie wyjątek 500; strona pokazuje „API niedostępne” zamiast pustego miejsca. Testy: zadanie 7 (e2e z bazą „w dół”), zadanie 4 (komponent dla 503).
2. **Odświeżenie głębokiego linku na hostingu statycznym** (np. `/miejsce/krakow`): serwer oddaje `200.html`, nie 404, a `/api/*` nie wpada w tę regułę. Test: `scripts/smoke.sh` w zadaniu 8.
3. **Brak lub zła zmienna środowiskowa** (`DATABASE_URL`, `PORT`): API kończy start czytelnym błędem, nie wisi. Testy: `config.spec.ts` w zadaniu 7.
4. **Uśpiony proces Node po okresie bez ruchu:** pierwsze zapytanie po przerwie dostaje odpowiedź (Passenger) albo watchdog z crona wznawia proces (wariant `nohup`). Test: `scripts/smoke.sh` po 30 min bezczynności, ręcznie w zadaniu 8.
5. **Sekret w repo:** `.env`, klucze SSH i `settings.local.json` nie trafiają do commita. Test: krok weryfikacji w zadaniu 1 i 3 (`git check-ignore`).

---

## Zadania dla Łukasza (blokują tylko zadanie 8)

- [ ] **A1. Pakiet cyber_Folks z SSH** (nie START). Kupujesz Ty; Claude nie zakłada kont.
- [ ] **A2. Pytania do supportu:** gotowa wiadomość w załączniku na końcu. Odpowiedzi wpisujemy do `open-questions.md`.
- [ ] **A3. Adres dla szkieletu:** tymczasowa subdomena lub domena techniczna pakietu. Docelowa domena dopiero przed wydaniem po etapie 3.
- [ ] **A4. GitHub:** sekrety deployu (`SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_KEY`, `SSH_KNOWN_HOSTS`, `DEPLOY_PATH_WEB`, `DEPLOY_PATH_API`) i ochrona gałęzi `main` (wymagany zielony CI). Wpisujesz Ty, w ustawieniach repo.

- [ ] **A5. Próba Node na hostingu (razem, zaraz po A1, przed zadaniem 8).** Ręcznie wgrany „hello world” w Node, bez commita. Sprawdzamy, co może wywrócić wariant A deployu:
  - NestJS 12 jest paczką ESM (`"type": "module"`). Czy „Aplikacje Node.js” uruchamiają plik startowy ESM? Jeśli ładują go przez `require()`, potrzebny plik `app.cjs` z `import('./dist/main.js')`.
  - Czy panel wymaga, żeby `node_modules` było symlinkiem do środowiska wirtualnego (CloudLinux)? Jeśli tak, zależności instalujemy na serwerze, a rsync nie wysyła `node_modules`.
  - Czy aplikację da się podpiąć pod ścieżkę `/api`, czy SSE przechodzi i co się dzieje po 30 min bez ruchu.
  Wyniki wpisujemy do `open-questions.md`; od nich zależy wariant w zadaniu 8.

Zadania 1–7 nie czekają na hosting (baza tymczasowo MariaDB 10.11, korekta po A2).

---

### Zadanie 1: Tag `v1` i dokumentacja `.claude/` w repo

**Gałąź:** `chore/claude-docs`

**Pliki:**
- Modyfikacja: `.gitignore` (dopisać `.claude/settings.local.json`, `.env.*`, `!.env.example`)
- Dodanie: cały `.claude/` (CLAUDE.md, docs/, plans/, skills/weather-app/)

- [ ] **Krok 1:** na obecnym `main` założyć tag `v1` z opisem „Vue 3 + Firebase + OpenWeatherMap SPA (2023)” i wypchnąć tag.
- [ ] **Krok 2:** gałąź z `main`, zmiana `.gitignore`.
- [ ] **Krok 3:** weryfikacja: `git check-ignore -v .claude/settings.local.json .env` wypisuje obie ścieżki; `grep -rnE "vscode-remote:/[/]|/home/[a-z]" .claude/` nic nie zwraca.
- [ ] **Krok 4:** commit `chore: add Claude project docs and v1 tag notes`, push, PR do `main`.

### Zadanie 2: Skille do stosu i serwer MCP Nuxta

**Gałąź:** `chore/agent-skills`

Skille kopiujemy ręcznie z przypiętych commitów (te same, które sprawdził raport PDF), bez `npx skills`, żeby nie uruchamiać cudzego CLI. Treść przeczytana 2026-12-15: bez poleceń sieciowych, ukrytych znaków i skryptów do uruchamiania.

| Skill | Źródło (commit) | Decyzja | Zmiany lokalne |
|---|---|---|---|
| `vue-best-practices` | vuejs-ai/skills `198f0cd` | bierzemy | brak |
| `vue-testing-best-practices` | vuejs-ai/skills `198f0cd` | bierzemy | brak |
| `vue-pinia-best-practices` | vuejs-ai/skills `198f0cd` | bierzemy | brak |
| `reka-ui` (v2.11) | onmax/nuxt-skills `c58c556` | bierzemy | bez `scripts/` i `agents/` |
| `nuxt-i18n` | onmax/nuxt-skills `c58c556` | bierzemy | bez `agents/` |
| `accessibility` (WCAG 2.2 AA, nadzbiór naszego 2.1 AA) | oakoss/agent-skills `85e3a39` | bierzemy | brak |
| `nestjs-best-practices` | Kadajett/agent-nestjs-skills `3986e0c` | bierzemy po przycięciu | usunięte reguły `db-*`, `micro-*`, `security-auth-jwt`, `perf-use-caching`, `arch-use-repository-pattern` (TypeORM), `perf-optimize-database` (TypeORM) i ich wpisy w `SKILL.md`; usunięta sekcja „Full Compiled Document” z linkiem do pełnego `AGENTS.md` |
| `drizzle-orm` | oakoss/agent-skills | **pomijamy** | pisany pod PostgreSQL (`pgTable`, `.returning()`, `onConflictDoUpdate`), a MySQL tego nie ma; do ponownej oceny w etapie 1 |
| `nuxt`, cała kolekcja antfu | antfu/skills | **pomijamy** | skill pod przedpremierowy Nuxt 5; prywatne skille autora wypychają gałęzie |
| `om-code-review` | open-mercato/skills `531b104` (kopia w `~/projects/devMentor/my-app`) | bierzemy | brak; działa z `.ai/agentic.config.json` |
| `om-check-and-commit` | open-mercato/skills `531b104` | bierzemy | brak |
| `om-open-pr` | open-mercato/skills `531b104` | bierzemy z rozszerzeniem lokalnym | `.ai/skills/om-open-pr/SKILL.md`: pliki dodawane jawnie zamiast `git add -A`, bez etykiet |
| `om-integration-tests` | open-mercato/skills `531b104` | **później** | w etapie 2 lub 7, razem z Playwrightem |
| `om-auto-*`, `om-pr-autopilot`, `om-smart-test`, reszta `om-*` | open-mercato/skills | **pomijamy** | tryb autonomiczny; `om-auto-review-pr` uruchamia kod z cudzych PR-ów (audyt devMentor, F2); `om-smart-test` zbędny przy małym repo |

**Pliki:**
- Dodanie: `.claude/skills/<10 skilli z tabeli>/`, `.claude/skills/THIRD_PARTY.md` (źródło, commit, licencja, zmiany lokalne), `.mcp.json` (`{"mcpServers":{"nuxt":{"type":"http","url":"https://nuxt.com/mcp"}}}`)
- Dodanie (dla `om-*`): `.ai/agentic.config.json` (`baseBranch: "main"`, `tracker: "github"`, `labels.enabled: false`, `qaGate: false`, `validation.commands`: `pnpm lint`, `pnpm type-check`, `pnpm test`, `pnpm build`; komendy działają od zadania 3), `.ai/trackers/github.md` (z devMentor, już po audycie; token tylko z konta właściciela repo, bez przejścia na konto aktywne), `.ai/skills/om-open-pr/SKILL.md` (rozszerzenie z kolumny „Zmiany lokalne”)
- Modyfikacja: `.claude/CLAUDE.md` (nowa sekcja „Decyzje projektu mają pierwszeństwo przed skillami”)

Treść sekcji w CLAUDE.md (dokładnie te punkty):
- Nuxt 4 budowany statycznie (`nuxt generate`), bez SSR na produkcji; bez Nuxt UI i shadcn-vue: własny design system na Reka UI + Tailwind 4.
- API: NestJS + Drizzle + MySQL/MariaDB (`drizzle-orm/mysql-core`, bez `.returning()`: używać `$returningId()`); bez TypeORM, bez Prisma.
- Kolejka: tabela w bazie + systemowy cron; bez Redisa i BullMQ.
- Sesje w ciasteczkach na tym samym adresie co front (`/api` za proxy); bez JWT, bez CORS.
- Zewnętrzne API tylko bez klucza, z maksymalnym cache na backendzie.
- Testy: Vitest w całym repo (także API).
- Dostępność: cel WCAG 2.1 AA; skill `accessibility` opisuje 2.2 AA, więc jego wskazówki spełniają też 2.1.
- Instrukcje użytkownika wygrywają ze skillami: przed commitem, pushem, tagiem i PR-em zawsze pytaj. Nadpisuje to regułę „Autonomous run — no user in the loop” ze skilli `om-*`.
- Code review robi `om-code-review`, commit po walidacji `om-check-and-commit`, PR `om-open-pr`.

- [ ] **Krok 1:** skopiować katalogi z przypiętych commitów, usunąć elementy z kolumny „Zmiany lokalne”.
- [ ] **Krok 2:** weryfikacja: każdy `SKILL.md` ma `name` równe nazwie katalogu; `ls .claude/skills/nestjs-best-practices/rules | grep -E '^(db-|micro-|security-auth-jwt|perf-use-caching|arch-use-repository-pattern|perf-optimize-database)'` nic nie zwraca; `grep -n AGENTS.md .claude/skills/nestjs-best-practices/SKILL.md` nic nie zwraca; `grep -rniE "curl |wget |npx skills" .claude/skills/` zwraca tylko akapity informacyjne, bez poleceń do wykonania przez agenta.
- [ ] **Krok 3:** nowa sesja Claude Code w repo: lista skilli pokazuje 10 nowych, `/mcp` pokazuje serwer `nuxt`; `jq . .ai/agentic.config.json` parsuje się bez błędu.
- [ ] **Krok 4:** commit `chore: add vetted agent skills and Nuxt MCP server`, PR.

Uwaga do licencji: vuejs-ai/skills ma plik LICENSE (MIT); licencję open-mercato/skills sprawdzamy przy kopiowaniu. onmax, oakoss i Kadajett deklarują MIT wyłącznie we frontmatterze `SKILL.md`. `THIRD_PARTY.md` zapisuje to wprost.

### Zadanie 3: Monorepo, narzędzia i `packages/shared`

**Gałąź:** `chore/monorepo`

**Pliki:**
- Usunięcie: pliki v1 z katalogu głównego (`src/`, `public/`, `index.html`, `vite.config.ts`, `tailwind.config.ts`, `postcss.config.ts`, `env.d.ts`, `tsconfig*.json`, `.eslintrc.cjs`, `package-lock.json`)
- Nowe: `package.json` (root, `private`, `packageManager: "pnpm@10.34.10"`, `engines.node: ">=24.15.0"`, skrypty `lint`, `type-check`, `test`, `test:int`, `build`, `format` wołające `pnpm -r`), `pnpm-workspace.yaml` (`apps/*`, `packages/*`), `tsconfig.base.json` (`strict`, `noUncheckedIndexedAccess`, `module`/`moduleResolution` `NodeNext` dla paczek Node), `eslint.config.mjs`, `.prettierrc.json` (przeniesiony z v1), `.editorconfig`, `.node-version`, `.npmrc` (`inject-workspace-packages=true`, potrzebne `pnpm deploy` w zadaniu 8), `README.md` (krótko: czym jest WeatherHub, link do tagu v1)
- Nowe: `packages/shared/package.json`, `packages/shared/src/index.ts`, `packages/shared/src/health.ts`, `packages/shared/src/health.test.ts`

**Interfejsy:**
- Produkuje (`@weatherhub/shared`):
  - `type HealthStatus = 'ok' | 'degraded'`
  - `interface HealthResponse { status: HealthStatus; db: 'up' | 'down'; version: string; time: string }` (`time` w ISO 8601)
  - `function healthFromDb(dbUp: boolean, version: string, now: Date): HealthResponse`

- [ ] **Krok 1:** test `health.test.ts`:
  - `healthFromDb(true, '0.1.0', new Date('2026-12-15T12:00:00Z'))` równa się `{ status: 'ok', db: 'up', version: '0.1.0', time: '2026-12-15T12:00:00.000Z' }`
  - `healthFromDb(false, …)` ma `status: 'degraded'`, `db: 'down'`
- [ ] **Krok 2:** `pnpm --filter @weatherhub/shared test` → FAIL (brak funkcji).
- [ ] **Krok 3:** implementacja `healthFromDb` w `packages/shared/src/health.ts`, eksport z `index.ts`.
- [ ] **Krok 4:** z katalogu głównego `pnpm install && pnpm lint && pnpm type-check && pnpm test` → wszystko zielone; `git check-ignore -v node_modules .env` wypisuje obie ścieżki.
- [ ] **Krok 5:** commit `chore: set up pnpm monorepo with shared package`, PR.

### Zadanie 4: Szkielet frontu `apps/web`

**Gałąź:** `feat/web-skeleton`

**Pliki:**
- Nowe: `apps/web/package.json`, `apps/web/nuxt.config.ts`, `apps/web/app/app.vue`, `apps/web/app/pages/index.vue`, `apps/web/app/components/HealthBadge.vue`, `apps/web/app/assets/css/main.css` (`@import "tailwindcss";`), `apps/web/vitest.config.ts`, `apps/web/test/HealthBadge.nuxt.spec.ts`, `apps/web/eslint.config.mjs`

**Interfejsy:**
- Konsumuje: `HealthResponse` z `@weatherhub/shared`.
- Produkuje: `HealthBadge.vue` (bez propsów) pobiera `/api/health` tylko w przeglądarce (`useFetch(..., { server: false })`) i pokazuje „API działa” / „API niedostępne” / „Sprawdzam API…”.

Wartości w `nuxt.config.ts`: `compatibilityDate` z dnia instalacji, `css: ['~/assets/css/main.css']`, `vite.plugins: [tailwindcss()]`, `nitro.devProxy['/api'] = { target: 'http://localhost:3001/api', changeOrigin: true }`, `modules: ['@nuxt/eslint', '@nuxt/test-utils/module']`.

- [ ] **Krok 1:** test `HealthBadge.nuxt.spec.ts` (`mountSuspended` + `registerEndpoint`):
  - endpoint zwraca `{ status: 'ok', db: 'up', … }` → tekst zawiera „API działa”
  - endpoint zwraca 503 z `{ status: 'degraded', db: 'down', … }` → tekst zawiera „API niedostępne”
- [ ] **Krok 2:** `pnpm --filter @weatherhub/web test` → FAIL.
- [ ] **Krok 3:** `HealthBadge.vue` i `index.vue` (nagłówek „WeatherHub”, podtytuł „Pogoda i klimat z otwartych danych publicznych”, `HealthBadge`).
- [ ] **Krok 4:** testy zielone; `pnpm --filter @weatherhub/web generate` tworzy `apps/web/.output/public/index.html` i `200.html`.
- [ ] **Krok 5:** `pnpm lint && pnpm type-check && pnpm test && pnpm build` z katalogu głównego → zielone. Commit `feat(web): add Nuxt skeleton with API health badge`, PR.

### Zadanie 5: CI w GitHub Actions

**Gałąź:** `ci/github-actions`

**Pliki:**
- Nowe: `.github/workflows/ci.yml`

Wartości: wyzwalacze `pull_request` i `push` na `main`; `pnpm/action-setup` (wersja z `packageManager`), `actions/setup-node` z `node-version-file: .node-version` i `cache: pnpm`; kroki `pnpm install --frozen-lockfile`, `pnpm lint`, `pnpm type-check`, `pnpm test`, `pnpm build`; `concurrency` anuluje starsze przebiegi tej samej gałęzi.

- [ ] **Krok 1:** workflow.
- [ ] **Krok 2:** weryfikacja: PR uruchamia CI i przechodzi; celowo zepsuty test na gałęzi roboczej daje czerwony CI (potem cofnięty, bez commita do PR).
- [ ] **Krok 3:** commit `ci: add lint, type-check, test and build workflow`, PR. Po merge'u: A4 (ochrona `main`).

### Zadanie 6: DDEV z bazą jak na produkcji

**Gałąź:** `chore/ddev`. Baza tymczasowo MariaDB 10.11; po A2 korekta jednej linii.

**Pliki:**
- Nowe: `.ddev/config.yaml`, sekcja „Uruchomienie lokalne” w `README.md`

Wartości: `name: weatherhub`, `type: generic`, `webserver_type: generic`, `nodejs_version: "24"`, `corepack_enable: true`, `database: { type: mariadb, version: "10.11" }` (tymczasowo, do A2), `web_extra_daemons` tylko dla `pnpm --filter @weatherhub/web dev --host 0.0.0.0 --port 3000` (demon API dochodzi w zadaniu 7), `web_extra_exposed_ports` z `container_port: 3000` na `http_port: 80` / `https_port: 443`, `web_environment: [DATABASE_URL=mysql://db:db@db:3306/db, PORT=3001]` (domyślne, lokalne dane DDEV, nie sekret).

- [ ] **Krok 1:** konfiguracja, `ddev start`.
- [ ] **Krok 2:** weryfikacja: `https://weatherhub.ddev.site` pokazuje stronę z zadania 4; `ddev mysql -e "SELECT VERSION()"` zwraca 10.11 (po A2: wersję produkcji).
- [ ] **Krok 3:** commit `chore: add DDEV config matching production database`, PR.

### Zadanie 7: Szkielet API `apps/api`

**Gałąź:** `feat/api-skeleton`. Po zadaniu 6.

**Pliki:**
- Nowe: `apps/api/package.json`, `apps/api/nest-cli.json`, `apps/api/tsconfig.json`, `apps/api/tsconfig.build.json`, `apps/api/vitest.config.ts` (z `unplugin-swc`), `apps/api/src/main.ts`, `apps/api/src/app.module.ts`, `apps/api/src/config/config.ts`, `apps/api/src/config/config.spec.ts`, `apps/api/src/db/database.module.ts`, `apps/api/src/db/db-health.ts`, `apps/api/src/db/db-health.spec.ts`, `apps/api/src/db/db-health.int-spec.ts`, `apps/api/src/health/health.controller.ts`, `apps/api/test/health.e2e-spec.ts`, `apps/api/eslint.config.mjs`
- Modyfikacja: `.github/workflows/ci.yml` (usługa `services.db` z `mariadb:10.11`, po A2 wersja produkcji; krok `pnpm test:int` z `DATABASE_URL`), `.ddev/config.yaml` (demon `pnpm --filter @weatherhub/api start:dev`)

**Interfejsy:**
- Konsumuje: `HealthResponse`, `healthFromDb` z `@weatherhub/shared`.
- Produkuje:
  - `interface AppConfig { databaseUrl: string; port: number; version: string }`
  - `function loadConfig(env: Record<string, string | undefined>): AppConfig` (rzuca `Error` z nazwą brakującej lub złej zmiennej)
  - token `DRIZZLE` (instancja `MySql2Database`) z `DatabaseModule`
  - `class DbHealth { constructor(execute: () => Promise<unknown>, timeoutMs = 2000); check(): Promise<boolean> }`: `execute` to `SELECT 1` przez Drizzle; `false` przy błędzie lub po przekroczeniu `timeoutMs`
  - `GET /api/health` → 200 z `HealthResponse`, gdy baza działa; 503 z tym samym kształtem i `status: 'degraded'`, gdy nie
  - globalny prefiks `api` w `main.ts`, nasłuch na `127.0.0.1:${port}`

- [ ] **Krok 1:** testy `config.spec.ts`:
  - brak `DATABASE_URL` → `loadConfig` rzuca błąd zawierający `DATABASE_URL`
  - brak `PORT` → `port === 3001`
  - `PORT=abc` → błąd zawierający `PORT`
- [ ] **Krok 2:** test `health.e2e-spec.ts` (supertest, `DbHealth` podmieniony): `check()` → `true` daje 200 i `status: 'ok'`; `false` daje 503 i `status: 'degraded'`.
- [ ] **Krok 3:** test `db-health.spec.ts` (bez bazy): `execute` odrzuca promise → `check()` daje `false`; `execute` nigdy się nie kończy, `vi.useFakeTimers()`, przesunięcie o 2000 ms → `check()` daje `false` (ścieżka limitu czasu).
- [ ] **Krok 3a:** test `db-health.int-spec.ts` (tylko `test:int`): przy prawdziwym `DATABASE_URL` `check()` zwraca `true`; przy `mysql://x:y@127.0.0.1:1/none` (odmowa połączenia) zwraca `false` w mniej niż 3 s.
- [ ] **Krok 4:** `pnpm --filter @weatherhub/api test` → FAIL.
- [ ] **Krok 5:** implementacja według interfejsów.
- [ ] **Krok 6:** `pnpm test` zielone bez bazy; `ddev exec pnpm test:int` zielone; `https://weatherhub.ddev.site` pokazuje „API działa”, a po `ddev stop` samej bazy (lub złym `DATABASE_URL`) „API niedostępne”.
- [ ] **Krok 7:** `pnpm lint && pnpm type-check && pnpm test && pnpm build`, CI na PR zielony (z usługą bazy). Commit `feat(api): add NestJS skeleton with database health check`, PR.

### Zadanie 8: Pierwszy deploy na cyber_Folks

**Gałąź:** `chore/deploy`. **Czeka na:** A1–A5 i zadanie 7.

Wariant uruchamiania API wybieramy po odpowiedzi supportu (A2) i próbie (A5):
- **A (preferowany): „Aplikacje Node.js” w DirectAdmin** (Passenger), aplikacja podpięta pod ścieżkę `/api` domeny, plik startowy `dist/main.js`, restart przez `tmp/restart.txt`. Bez proxy w `.htaccess`.
- **B: `nohup` + watchdog z crona** co 5 min (`scripts/ensure-api.sh`: `curl -fsS http://127.0.0.1:$PORT/api/health` albo ponowny start), proxy `/api` w `.htaccess` do `127.0.0.1:$PORT`.

**Pliki:**
- Nowe: `apps/web/public/.htaccess` (fallback na `/200.html` dla nieistniejących plików i katalogów, z wyjątkiem `^/api/`; w wariancie B także reguła proxy), `scripts/deploy.sh` (rsync przez SSH: `apps/web/.output/public/` → `$DEPLOY_PATH_WEB`, wynik `pnpm --filter @weatherhub/api deploy --prod` → `$DEPLOY_PATH_API`, potem restart; `rsync --delete` z wykluczeniami `.env`, `tmp/`, a jeśli A5 tak wykaże, także `node_modules`), `scripts/smoke.sh <base-url>`, `.github/workflows/deploy.yml` (po zielonym CI na `main`, sekrety z A4; klucz hosta z `SSH_KNOWN_HOSTS`, bez wyłączania weryfikacji hosta), `.env.example` (nazwy zmiennych bez wartości), sekcja „Wdrożenie” w `README.md`
- Wariant B: `scripts/ensure-api.sh`

`scripts/smoke.sh` sprawdza i kończy się kodem ≠ 0 przy błędzie:
- `GET /` → 200 i w treści „WeatherHub”
- `GET /miejsce/nie-istnieje` → 200 i ta sama powłoka aplikacji (fallback `200.html`)
- `GET /api/health` → 200 i JSON z `"status":"ok"`

- [ ] **Krok 1:** na serwerze (raz, ręcznie przez SSH): baza i użytkownik w panelu, plik `.env` z `DATABASE_URL` poza katalogiem publicznym, klucz publiczny w `~/.ssh/authorized_keys`. Hasła tylko w `~/private/connection-details.txt`.
- [ ] **Krok 2:** pierwszy deploy ręcznie: `scripts/deploy.sh`, potem `scripts/smoke.sh https://<adres z A3>` → wszystkie trzy sprawdzenia OK.
- [ ] **Krok 3:** test uśpienia: po 30 min bez ruchu `scripts/smoke.sh` znowu OK (Review Focus 4).
- [ ] **Krok 4:** `deploy.yml`, merge do `main` uruchamia deploy i `smoke.sh` w CI.
- [ ] **Krok 5:** commit `chore: add deployment to cyber_Folks`, PR. Odpowiedzi supportu i wybrany wariant dopisane do `master-plan.md`.

**Etap 0 skończony, gdy:** CI na `main` jest zielony, a `scripts/smoke.sh` przechodzi na cyber_Folks.

---

## Załącznik: wiadomość do supportu cyber_Folks (A2)

> Dzień dobry, planuję na pakiecie [NAZWA PAKIETU] aplikację: statyczny front (HTML/JS) i API w Node.js z bazą danych. Proszę o informacje:
> 1. Czy aplikacja z „Aplikacje Node.js” (Passenger) jest usypiana przy braku ruchu, a jeśli tak, po jakim czasie?
> 2. Czy dozwolony jest długo działający proces Node uruchomiony przez SSH (np. `nohup`), nasłuchujący na porcie lokalnym? Jakich portów mogę używać?
> 3. Jakie są limity RAM, CPU i liczby procesów dla Node.js na tym pakiecie?
> 4. Czy aplikację Node.js można podpiąć pod ścieżkę domeny (np. `/api`), a jeśli nie, czy działa proxy z `.htaccess` (`RewriteRule … [P]`) do `127.0.0.1:port` na LiteSpeed?
> 5. Czy Server-Sent Events (długie połączenia HTTP) przechodzą bez buforowania i bez zrywania po kilkudziesięciu sekundach?
> 6. Jakie wersje Node.js są dostępne? Potrzebuję co najmniej 24.15.
> 7. Czy `node_modules` musi być w określonym miejscu lub jako symlink (wymóg Passengera)?
> 8. Czy jest darmowy certyfikat SSL (Let's Encrypt) dla domeny i subdomen?
> 9. Jaki silnik i wersja bazy są na serwerze (MySQL czy MariaDB, dokładna wersja)? Czy połączenie jest tylko z localhost i jaki jest limit połączeń?
> 10. Cron: jaki jest najkrótszy interwał i maksymalny czas trwania zadania?
>
> Dziękuję.
