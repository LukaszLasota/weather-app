# WeatherHub

A weather app in Polish and English, with forecasts for the whole world and extra data for places in Poland. A full-stack portfolio project with the emphasis on the front end.

Work in progress. The first version (Vue 3 SPA with Firebase and OpenWeatherMap, 2023) is kept under the [`v1`](https://github.com/LukaszLasota/weather-app/tree/v1) tag.

## Stack

- `apps/web`: Nuxt 4 with Tailwind CSS 4, built as a static site
- `apps/api`: NestJS (Express) with MySQL/MariaDB through Drizzle
- `packages/shared`: types and helpers shared by both
- Weather data from [Open-Meteo](https://open-meteo.com/), no API keys

The API is documented with OpenAPI, built from the same Zod schemas that validate requests: Swagger UI at `/api/docs`, the document at `/api/docs-json`.

## Development

Requires Node 24.15+ and pnpm (enable it with `corepack enable`).

```sh
pnpm install
pnpm lint
pnpm type-check
pnpm test
pnpm build
```

Run the front end at http://localhost:3000 with `pnpm --filter @weatherhub/web dev`. It proxies `/api` to the API on port 3001 (`pnpm --filter @weatherhub/api start:dev`, which needs `DATABASE_URL`); without the API the start page reports it as unavailable.

The apps use the built `packages/shared` (`dist/`). `pnpm install` builds it; after changing `packages/shared`, rebuild it with `pnpm --filter @weatherhub/shared build`.

### Local environment (DDEV)

[DDEV](https://ddev.com/) runs the front end and the API together with MariaDB 10.6, the database version used in production. Install the dependencies first, then start it:

```sh
pnpm install
ddev start
```

Dependencies are installed on the host (Linux or WSL, x64) and shared with the container; if DDEV was started before `pnpm install`, run `ddev restart`. Do not run the dev servers on the host while DDEV is running (`pnpm --filter @weatherhub/web dev` or `pnpm --filter @weatherhub/api start:dev`): they would share `apps/web/.nuxt` and `apps/api/dist` with the container.

The site is at https://weatherhub.ddev.site. If ports 80 and 443 are taken on your machine, DDEV uses other ports; `ddev describe` shows the URL. `ddev mysql` opens the database shell, and `ddev exec pnpm test:int` runs the tests that need the database.

## Deployment

Production is a shared host (CloudLinux, LiteSpeed, DirectAdmin) that also runs other sites under the same account. The front end is static files in the subdomain's document root; the API is one `node` process on `127.0.0.1:$PORT`, reached through a proxy rule in `.htaccess` (`scripts/deploy/htaccess`).

Every push to `main` (and "Run workflow" on `main`) runs CI, then:

1. `package` builds `weatherhub-release.tgz` with `scripts/deploy/pack.sh`: `api/` (`pnpm deploy --prod`) and `web/` (`nuxt generate` plus the `.htaccess` templates). It builds in the working tree, like `pnpm build`.
2. `deploy` sends it with `scripts/deploy/push.sh`, unless the server already runs a newer commit (a re-run of an old workflow) or nothing the release is built from changed since the deployed commit (a docs-only merge) and that release passed the smoke test. "Run workflow" deploys anyway. On the server `remote.sh deploy` unpacks it into `~/weatherhub/releases/<time>-<commit>/`, applies its database migrations (see below; on failure the running release stays), points `current` at it, restarts the API and waits until the new process logs that it listens and `/api/health` answers (200, or 503 while the database is down), then copies the front into the document root. If either step fails, the previous release comes back.
3. `scripts/deploy/smoke.sh` checks the live site: pages, deep links, `/api/health` with `"status":"ok"`, the OpenAPI document, a rejected invalid query (400), the HTTPS redirect and the security headers. It never calls the weather source, so an Open-Meteo outage cannot roll back a deploy. If it passes, `remote.sh confirm` records the release as checked; if it fails, `remote.sh rollback` restores the previous release and the job fails.

The deploy secrets live in the GitHub environment `production` (Settings → Environments, deployment branches: `main` only), not in repository secrets: the repository is public. They are `SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_KEY` (the CI deploy key), `SSH_KNOWN_HOSTS` (the output of `ssh-keyscan -p <port> <host>`, so lines start with `[host]:port`) and `DEPLOY_BASE_URL` (`https://<host>`). The deploy key may run `remote.sh` only. A release still runs as the account's user, so the key is as sensitive as the account.

### Database migrations

`apps/api/src/db/schema.ts` is the schema; `pnpm --filter @weatherhub/api db:generate` writes a migration for each change into `apps/api/drizzle/`, and CI (`db:check`) fails when the two disagree. A deploy runs `ensure-api.sh migrate`, which runs the release's `dist/migrate.js` with the API's `node`, heap flags and `shared/.env`. It prints one line, `migrate: done` or `migrate: failed (<error code>)`, never the connection details. That happens before `current` switches, while the old API still serves, so the rules are:

- **Migrations only add.** New tables, columns with a default or nullable, indexes. The old release must keep working on the new schema, and a rollback does not undo a migration. Renaming or dropping takes two releases: first stop using the old thing, then remove it.
- **Every statement can run twice.** MariaDB does not roll back DDL, so a migration cut off halfway has applied some statements and is not recorded. Edit the generated SQL to `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS` and `ADD COLUMN IF NOT EXISTS`. `db:check` refuses those three without `IF NOT EXISTS`, and migrations whose `when` is not newer than the previous one (drizzle would skip them); any other kind of statement (a foreign key, a unique key, a data update) needs the same care by hand.

When a deploy fails with `remote: migrations failed`, the old release keeps running. Fix the cause (the error code says which: a missing privilege, the database down, a statement MariaDB rejects) and deploy again: applied statements are skipped thanks to `IF NOT EXISTS`. If a statement can never succeed, fix it in the migration itself, which production has not recorded yet (only a finished migration lands in `__drizzle_migrations`), and deploy that commit. Never edit a migration that production has already recorded.

### Server layout

```
~/weatherhub/
  bin/remote.sh, bin/ensure-api.sh   installed by scripts/deploy/install-server.sh
  shared/.env                        PORT=<35100-35599> and DATABASE_URL (chmod 600)
  shared/deploy.conf                 WEB_DIR=<document root> and NODE_BIN=<node 24 binary>
  releases/<time>-<commit>/          the newest 3, plus the one named by previous if not among them (.passed: passed smoke.sh once)
  current -> releases/...            the running release; previous names the one before
  checked                            the last release that passed smoke.sh
  logs/api.log                       API and watchdog log, rotated at 5 MB
```

`ensure-api.sh check` runs from cron every 15 minutes (the host advises against running it every minute). It starts the API when it is not running, and restarts it after three checks in a row without an answer or when it uses more than 256 MB, so a dead process is back within 15 minutes and a hung one within 45. It never starts the API while something else answers on the port: the loopback interface is shared with other accounts.

`shared/.env` and `shared/deploy.conf` are plain `KEY=value` lines, read without a shell: no quotes, no `export`, no comments after a value. After changing `PORT`, run `weatherhub/bin/remote.sh restart` with your own key right away: it restarts the API on the new port and writes the new port into `.htaccess`. Without it the watchdog moves the API to the new port within 45 minutes (three checks) while the proxy still points at the old one.

### One-time setup

With your own SSH key (`SSH_HOST`, `SSH_PORT`, `SSH_USER` set):

1. Create the database and its user in the panel, then set its character set: `ALTER DATABASE <name> CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci` (the server default is utf8mb3). A user the panel creates for `localhost` only connects through the socket: see `apps/api/.env.example`.
2. `scripts/deploy/install-server.sh` creates `~/weatherhub/` and installs the server scripts. Run it again whenever `scripts/deploy/server/` changes: CI checks that the installed scripts match the repo and refuses to deploy otherwise.
3. Write `~/weatherhub/shared/.env` and `~/weatherhub/shared/deploy.conf` (see `apps/api/.env.example`) and create an empty `.weatherhub-deploy` file in the document root. `remote.sh` refuses to sync into a directory without it.
4. Add the cron line `*/15 * * * * $HOME/weatherhub/bin/ensure-api.sh check >/dev/null 2>&1`, with `$HOME` written out. DirectAdmin keeps the crontab in sync both ways on this host, so `crontab -e` and the panel's cron page both work; `remote.sh status` reports whether the line is there, and `push.sh` warns when it is not.
5. Add the CI deploy key to `~/.ssh/authorized_keys` as `restrict,command="$HOME/weatherhub/bin/remote.sh" ssh-ed25519 <key>`, with `$HOME` written out.

A manual deploy, for example the first one, is `scripts/deploy/pack.sh release.tgz` followed by, with the same `SSH_*` variables, `DEPLOY_BASE_URL=https://<host> scripts/deploy/push.sh release.tgz "$(git rev-parse HEAD)"`; add `DEPLOY_FORCE=1` to deploy a commit that is already deployed.
