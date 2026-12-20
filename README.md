# WeatherHub

A weather app in Polish and English, with forecasts for the whole world and extra data for places in Poland. A full-stack portfolio project with the emphasis on the front end.

Every page lives under `/pl/` or `/en/`, with the same path names in both languages (e.g. `/pl/place/3094802-krakow`). The bare `/` sends visitors to a language: the one they chose before (cookie `i18n_redirected`), else Polish when their browser lists Polish first, else English. The server does it with a 302 in `.htaccess`; `public/index.html` does the same in the browser where those rules do not run.

Work in progress. The first version (Vue 3 SPA with Firebase and OpenWeatherMap, 2023) is kept under the [`v1`](https://github.com/LukaszLasota/weather-app/tree/v1) tag.

## Stack

- `apps/web`: Nuxt 4 with Tailwind CSS 4, built as a static site
- `apps/api`: NestJS (Express) with MySQL/MariaDB through Drizzle
- `packages/shared`: types and helpers shared by both
- Weather data from [Open-Meteo](https://open-meteo.com/) (CC BY 4.0), no API keys

## Front end

`apps/web` is Nuxt 4 with Vue 3 (Composition API, `<script setup>`, TypeScript), generated as static pages (`nuxt generate`) and served next to the API.

- **Pages:** start (search, the current weather for your first saved place or the one you viewed last, your saved places), a place (now, the next 48 hours as a chart, 16 days, sun) and the data sources. A place's address is its GeoNames id plus a readable name (`/en/place/3094802-krakow`), or coordinates for your own position.
- **Design system:** our own components (`components/ui`) on [Reka UI](https://reka-ui.com/) primitives and Tailwind CSS 4, with colour, spacing and type tokens in `assets/css/tokens.css`, a light and a dark theme, and self-hosted fonts (Inter, Space Grotesk). No component library on top.
- **Languages:** Polish and English through `@nuxtjs/i18n`, every page under `/pl/` or `/en/`; the messages of each language load as their own chunk.
- **State:** saved places (up to 20) and the last place you looked at live in the browser (`localStorage`, Pinia), with no account; other tabs follow changes. Units (°C/°F, km/h, mph, m/s) and the theme are stored the same way.
- **Charts:** ECharts through `vue-echarts`, with a button that shows the same data as a table.
- **Accessibility:** the target is WCAG 2.1 AA: keyboard use everywhere, visible focus, live regions for loading and errors, colour contrast checked in tests.
- **Tests:** Vitest with `@nuxt/test-utils` and happy-dom (`pnpm --filter @weatherhub/web test`), including axe-core checks of whole pages.
- **Storybook:** the `ui` components with their states, `pnpm --filter @weatherhub/web storybook` (port 6006).

## API

The front end only talks to our API, at `/api` on the same address. Every request and response is described by a Zod schema in `packages/shared`, which the API validates against and the front end reuses for its types. The same schemas build the OpenAPI document: Swagger UI at `/api/docs`, the JSON at `/api/docs-json`.

| Route | What it returns |
| --- | --- |
| `GET /api/forecast?lat=&lon=` | current conditions, the next 48 hours and 16 days for a point (metric units) |
| `GET /api/places/search?q=&lang=pl\|en` | up to 10 places matching a name, best first (`lang` defaults to `en`) |
| `GET /api/places/:id?lang=pl\|en` | one place by its GeoNames id, e.g. for a page address that holds the id |
| `GET /api/places/nearest?lat=&lon=&lang=pl\|en` | the town or village nearest to a point, within 5 km (404 `place_not_found` beyond), answered like `/api/places/:id`; the front end names "my location" after it and keeps "My location" on a 404 |
| `GET /api/climate?lat=&lon=` | the last 30 days, today and the next 7 at a point, each with the 1991–2020 normal of its calendar day (see Climate normals) |
| `GET /api/health` | `ok` or `degraded` (database down, 503), for the watchdog and the deploy check |
| `GET /api/status` | counters of the running process (see Observability) |

```sh
curl 'https://weatherhub.ddev.site/api/forecast?lat=50.06&lon=19.94'
# {"location":{"latitude":50.1,"longitude":19.9,"timezone":"Europe/Warsaw",...},
#  "current":{"time":"2026-12-18T14:00","temperature":1.4,"weatherCode":3,"windGusts":18.4,...},
#  "hourly":[...48 hours...],"daily":[...16 days...],
#  "meta":{"currentFetchedAt":"2026-12-18T13:04:12.000Z","forecastFetchedAt":"...","stale":false}}

curl 'https://weatherhub.ddev.site/api/places/search?q=Krak%C3%B3w&lang=pl'
# {"results":[{"id":3094802,"name":"Kraków","latitude":50.06143,"longitude":19.93658,"country":"Polska",...}]}

curl 'https://weatherhub.ddev.site/api/places/3094802?lang=pl'
# {"id":3094802,"name":"Kraków","admin1":"Województwo małopolskie","timezone":"Europe/Warsaw",...}
```

Every error has the shape `{ statusCode, error, message }` (except the health check's 503, which keeps its usual body). Our own conditions carry a code in `error`:
- `source_unavailable` (503): Open-Meteo or the database does not answer;
- `budget_exhausted` (503, with `Retry-After`);
- `source_error` (502): Open-Meteo sent something unusable;
- `too_many_new_places` (429, with `Retry-After`): the new-places or the search quota is used up;
- `place_not_found` (404): no place has this id.

The per-address request limit answers 429 with `error: "Too Many Requests"` and `Retry-After`.

Invalid queries get 400, never a guess: `lat=`, `lat=abc`, a repeated `lat` and `lat=91` are all rejected, and so is a place id that is not a whole number from 1 to 2³¹ − 1.

## Caching and call budget

Open-Meteo's free tier allows 600 calls a minute, 5,000 an hour, 10,000 a day and 300,000 a month per IP address, and the hosting IP is shared with other accounts. The API therefore answers from a cache in the database and calls the source only when the cache cannot help.

- **Keys.** A forecast is two entries, `current:v2:<lat>:<lon>` and `forecast:v1:<lat>:<lon>`, with the coordinates rounded to a 0.1° grid (the model's resolution), so nearby points share them. A search is `search:v1:<lang>:<query>`, with invisible characters stripped, whitespace trimmed and collapsed, and the query lowercased and NFC-normalised. A place lookup is `place:v1:<lang>:<id>`. The version changes when the stored shape changes, so old entries simply stop matching (`current` went to `v2` when wind gusts replaced cloud cover). In the table the key is its SHA-256, because the column's collation ignores accents (`żary` would match `zary`).
- **Lifetimes.** Current conditions stay fresh for 15 minutes, the forecast for an hour, and a search or a place for 30 days. An unknown place id is not cached; the new-places limit below bounds what such lookups cost.
- **Stale-while-revalidate.** After that, an entry is still served for 48 hours (30 days for a search or a place) while one background request refreshes it. The response then has `Cache-Control: no-cache`, and a forecast also has `meta.stale: true`. A key whose refresh (or cache write) failed is not refreshed in the background for 60 s. Concurrent requests for the same missing key wait for one load.
- **Reading back.** Each entry is checked against its schema when read. One that does not match, for example after a rollback, counts as missing.
- **HTTP caching.** Fresh responses get `Cache-Control: public, max-age=<seconds left>` (at most a day for a search or a place) and a weak `ETag`.
- **Budget.** Every call is counted in the minute, hour, day and month windows (UTC), using the cost Open-Meteo reports in `X-RateLimit-Cost`. Calls stop at half of each limit: 300, 2,500, 5,000 and 150,000. A 429 from Open-Meteo stops all calls for its `Retry-After`, else until the window its message names ends, else for an hour (at least a minute, at most 31 days).
- **Database down.** If the database is down, the budget cannot be checked, so the API does not call the source and answers 503 (fail closed). Cached data is unreachable then too.
- **Per-client limits.** Each address gets 60 requests a minute, counted together across all routes but `/api/health` (docs files are not counted either). It also gets at most 10 places new to the cache a minute, 100 an hour and 300 a day (forecasts and place lookups), and 60 new searches a minute (in practice the request limit), 300 an hour and 600 a day (a search box asks as the user types), so one client cannot spend the budget. Fresh hits do not count against the new-places limit; a stale hit's background refresh does, and when the limit is used up the stale data is served without a refresh. The address is the last `X-Forwarded-For` value when the request comes from the local proxy. It is used for limits only, never for access.

## Climate normals

`/api/climate` compares the recent days with 1991–2020, the current WMO reference period. The days (highest, lowest and mean temperature, precipitation, snowfall) come from the forecast API with `past_days=30`, cached for an hour like the forecast, on the 0.1° grid. The normals come from the ERA5 reanalysis in Open-Meteo's archive, on its own 0.25° grid, and are kept for good in the `climate_normals` table: one row per cell and calendar day (366, with 29 February), its statistics as JSON.

- **The normal of a day.** For each year of the period, the day and a week on each side (15 days, 450 values): mean, 10th and 90th percentile of the three temperatures, mean and 90th percentile of precipitation, the share of days with at least 1 mm, and mean snowfall. Records (highest maximum, lowest minimum, most precipitation, most snow) and their years come from the calendar day itself. In a common year, 29 February is 28 February in the sample; its records come from leap years only.
- **Days.** `forecast` marks the days from the one the data was fetched on. A response with normals may be cached until the recent days expire, but never past midnight at the place, when every date moves.
- **Preparing a cell.** A cell asked for the first time has no normals: the answer says `preparing`, carries the days without normals and is not cached (`no-store`), while a queue in the API downloads 30 years of days in six calls of five years (about 65 each, 392 together, weighted by Open-Meteo as days / 14 × variables / 10) and writes the 366 rows at once. One cell at a time, about three minutes each. A failed call or write is tried once more; a cell that still fails is not tried again for 10 minutes. The queue holds at most 20 cells. It lives in memory: a restart drops it, and the next request starts the cell again.
- **Budget.** An archive call is refused once the window's total, forecasts included, would pass 150 a minute, 1,500 an hour or 4,000 a day, so forecasts always keep at least 150 a minute and 1,000 an hour and a day. That is 3 new cells an hour and about 10 a day, fewer when forecasts are busy. A cell is started only when the hour and the day still hold all of it, and it waits for a full minute (5 minutes at most in all). A longer wait (a full hour or day, a block after a 429) drops the queue: new cells get `unavailable` with `retryAt`. These waits are not counted as budget rejections on `/api/status`.
- **Per-client limit.** Each address may start 2 new cells a minute, 3 an hour and 10 a day (asking again for a cell already in the queue does not count). Past the limit the days come with `unavailable` and `retryAt`, not with an error.
- **Stand-in from NASA POWER.** While a cell's ERA5 normals are missing, the answer carries normals from [NASA POWER](https://power.larc.nasa.gov/) (keyless, MERRA-2 reanalysis): `source: "power"`, a coarser ½° × ⅝° cell, and `pending: true` while the ERA5 cell is being prepared (the answer is then not cached). All 30 years of a cell come in one request of about 2 seconds, fetched once and stored for good in the same table. NASA asks for one request per cell, so at most 60 new cells an hour are fetched, two at a time, and each takes one from the client's new-places limit; a cell whose data lacks too much is not asked for again for a day. POWER gives snowfall as water, converted at 7 cm of snow per 10 mm (an estimate); its snowfall is land-only, so over the sea a day's precipitation counts as snow when the mean temperature is below freezing. If POWER fails, the answer says `preparing` or `unavailable` as above. Data: NASA Langley Research Center (LaRC) POWER Project, funded through the NASA Earth Science Division.
- **Nightly fill.** `dist/climate-fill.js` prepares the ERA5 cells of places in Poland, the cell of the most populous place first (populations from GeoNames, in `geo_places`), skipping cells already done. A run takes 5 cells, half of a day's 4,000, and waits out a full hour instead of stopping. Cron runs it once a night with `ensure-api.sh climate-fill`, which writes its one line (`climate-fill: prepared 5 cells, 723 left`) to the API log. Without populations (a failed import) it skips the night; a second failed cell ends the run. Poland has about 730 cells: the largest cities are done within a month, the whole country in about five. By hand, locally: `ddev exec "cd apps/api && node dist/climate-fill.js --cells 1"`.

## Observability

- **Logs.** The API logs one JSON object per line to `logs/api.log` on the server. Each request adds a line once it ends:

  ```json
  {"level":"log","pid":13849,"timestamp":1797540111937,"context":"Request",
   "message":{"requestId":"79157413-…","method":"GET","route":"/api/forecast","status":200,"durationMs":28.2,"cache":"stale"}}
  ```

  - `route` is the matched route pattern, never the URL: query strings can hold a typed city.
  - The client's address is never logged.
  - `cache` is the worst outcome of the cache entries the response used.
  - `aborted: true` with `status: null` means the client left before the answer.
  - Other lines logged while a request is served, such as a warning that Open-Meteo did not answer, carry the same `requestId` at the top level.
  - The watchdog writes its own plain-text `[ensure-api]` lines to the same file, so filter before piping to `jq`, for example with `grep '^{' logs/api.log | jq …`.
- **`X-Request-Id`.** Every response carries this header with that `requestId`.
- **`GET /api/status`.** It shows counters kept in memory since the process started:
  - `version`, `uptimeSeconds` and `memoryRssMb`;
  - per kind of cache entry (`current`, `forecast`, `search`, `place`), how many requests were served `hit`, `stale` or `miss` (loaded from the source, an unknown place included), `refused` (by the budget, a 429 or the new-places limit) or `error` (the source or the database failed);
  - `upstream`: calls to Open-Meteo, the ones that failed, and the ones the budget stopped before they went out;
  - the budget `used` and its `limit` in each window, and `blockedUntil` after a 429.

  `budget` and `blockedUntil` are `null` when the database does not answer.

## Scaling

The setup fits one process on shared hosting. The next steps, roughly in order, and when each one pays off:

1. **A CDN in front of the API.** Fresh responses already say how long they stay fresh (`public, max-age`, `ETag`), so a CDN could serve repeated forecasts without reaching Node. Stale responses (`no-cache`) and errors (`no-store`) would still reach it. Three things have to change with it:
   - The grid rounding happens inside the API, while a CDN keys on the URL. The front end should send coordinates already rounded to 0.1°, or the CDN should normalise the key.
   - Behind a CDN the last `X-Forwarded-For` value is the CDN's edge, so the per-client limits need the CDN's client-address header instead.
   - CDN hits never reach the logs or `/api/status`.

   Worth it as soon as traffic grows past what one process answers comfortably; the load test below handled about 770 cached forecasts a second.
2. **Several instances, and Redis.** The cache and the budget counters already live in the database, so several instances share them. Redis, as a second implementation of the `CacheStore` interface (`get`, `set`, `deleteExpired`), would only make the cache faster. What each process keeps in memory is the real work:
   - single-flight loads and the 60 s refresh backoff;
   - the throttler and the new-places and search quotas, whose limits multiply by the number of instances;
   - the call costs and 429 blocks the client could not write to the database yet;
   - the `/api/status` counters.

   The gap between checking and spending the budget also grows with instances. Moving these to Redis, or to the database with locks, pays off at the second instance, not before.
3. **Refreshing from a queue.** Today an entry refreshes only when someone asks for it. A cron-driven queue (a database table, planned for stage 4) can refresh popular places before they expire, so users never see stale data. Worth it once a few hundred places make up most of the traffic.
4. **Fetching the models ourselves.** Open-Meteo is built on open model data (for example ICON and GFS in GRIB format). Downloading and serving that data ourselves removes the call limits, but needs storage, CPU and upkeep far beyond shared hosting. It makes sense only if the free tier or its terms stop being enough.

Memory on one process, measured locally with the production flags (`--max-old-space-size=128 --max-semi-space-size=2`) and autocannon: 20 connections for 60 s on a cached forecast, a new `X-Forwarded-For` on every request (about 46,000 requests at 770 a second, p99 50 ms). RSS peaked at 187 MB, and at 190 MB in a second minute. After both it stayed near 187 MB: a plateau, not a leak. The watchdog restarts the API above 256 MB.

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
3. `scripts/deploy/smoke.sh` checks the live site: the root language redirect, pages, deep links, `/api/health` with `"status":"ok"`, the OpenAPI document, a rejected invalid query (400), the HTTPS redirect and the security headers. It never calls the weather source, so an Open-Meteo outage cannot roll back a deploy. If it passes, `remote.sh confirm` records the release as checked; if it fails, `remote.sh rollback` restores the previous release and the job fails.

The deploy secrets live in the GitHub environment `production` (Settings → Environments, deployment branches: `main` only), not in repository secrets: the repository is public. They are `SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_KEY` (the CI deploy key), `SSH_KNOWN_HOSTS` (the output of `ssh-keyscan -p <port> <host>`, so lines start with `[host]:port`) and `DEPLOY_BASE_URL` (`https://<host>`). The deploy key may run `remote.sh` only. A release still runs as the account's user, so the key is as sensitive as the account.

### Database migrations

`apps/api/src/db/schema.ts` is the schema; `pnpm --filter @weatherhub/api db:generate` writes a migration for each change into `apps/api/drizzle/`, and CI (`db:check`) fails when the two disagree. A deploy runs `ensure-api.sh migrate`, which runs the release's `dist/migrate.js` with the API's `node`, heap flags and `shared/.env`. It prints one line, `migrate: done` or `migrate: failed (<error code>)`, never the connection details. That happens before `current` switches, while the old API still serves, so the rules are:

- **Migrations only add.** New tables, columns with a default or nullable, indexes. The old release must keep working on the new schema, and a rollback does not undo a migration. Renaming or dropping takes two releases: first stop using the old thing, then remove it.
- **Every statement can run twice.** MariaDB does not roll back DDL, so a migration cut off halfway has applied some statements and is not recorded. Edit the generated SQL to `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS` and `ADD COLUMN IF NOT EXISTS`. `db:check` refuses those three without `IF NOT EXISTS`, and migrations whose `when` is not newer than the previous one (drizzle would skip them); any other kind of statement (a foreign key, a unique key, a data update) needs the same care by hand.

When a deploy fails with `remote: migrations failed`, the old release keeps running. Fix the cause (the error code says which: a missing privilege, the database down, a statement MariaDB rejects) and deploy again: applied statements are skipped thanks to `IF NOT EXISTS`. If a statement can never succeed, fix it in the migration itself, which production has not recorded yet (only a finished migration lands in `__drizzle_migrations`), and deploy that commit. Never edit a migration that production has already recorded.

### Place names (GeoNames)

`/api/places/nearest` reads the `geo_places` table: id, name, country, point and population of about 270,000 populated places, from the GeoNames dumps `cities500.zip` (the world, 500 people and up) and `PL.zip` (every Polish village), without abandoned, historical and destroyed places and without parts of towns. A district of a Polish city with powiat rights (Kraków, Warszawa) is named after its city. The names a page shows come from Open-Meteo by the id, as for any other place.

`dist/geonames-import.js` downloads both dumps, loads them into a work table and swaps it in at once; it prints one line, `geonames: imported <n> places`, `geonames: skipped (the table has places)` or `geonames: failed (<code>)`. A deploy runs it with `--if-empty` after the migrations (`ensure-api.sh geonames`), so only the first deploy downloads anything (and the first after the `population` column came, which the table's rows still lack); a failed import is logged and the deploy goes on, with "My location" instead of a name until the next one. GeoNames changes slowly: refresh by hand every few months, on the server from `current/api`, with the same `node`, heap flags and `--env-file=../../shared/.env` as `ensure-api.sh`, and without `--if-empty`. Locally: `ddev exec "cd apps/api && node dist/geonames-import.js"`.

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
5. Add the nightly climate fill: `30 2 * * * $HOME/weatherhub/bin/ensure-api.sh climate-fill >/dev/null 2>&1`, with `$HOME` written out. 02:30 Polish time is after midnight UTC all year, so the run starts a fresh budget day; it takes about an hour.
6. Add the CI deploy key to `~/.ssh/authorized_keys` as `restrict,command="$HOME/weatherhub/bin/remote.sh" ssh-ed25519 <key>`, with `$HOME` written out.

A manual deploy, for example the first one, is `scripts/deploy/pack.sh release.tgz` followed by, with the same `SSH_*` variables, `DEPLOY_BASE_URL=https://<host> scripts/deploy/push.sh release.tgz "$(git rev-parse HEAD)"`; add `DEPLOY_FORCE=1` to deploy a commit that is already deployed.
