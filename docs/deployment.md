# Deployment

How a merge to `main` reaches the shared host, and how the server is set up. Back to the [README](../README.md).

## Overview

Production is a shared host (CloudLinux, LiteSpeed, DirectAdmin) that also runs other sites under the same account. The front end is static files in the subdomain's document root; the API is one `node` process that listens on a unix socket, `~/weatherhub/run/api.sock`.

**The way to the API.** Every account on the server shares the loopback interface. On a port there, another account could call the API past the web server, and take the port while the API is down to read the cookies and passwords sent to it. Only our account can open the socket, and only the web server can write to the one between LiteSpeed and the relay. LiteSpeed cannot proxy from `.htaccess` to a socket, so it starts a small relay as our user (the `Passenger` directives in `scripts/deploy/htaccess-api`, published as `api/.htaccess`) and hands it every request under `/api`. The relay (`scripts/deploy/server/relay/app.cjs`) passes them to the socket, keeps nothing and logs nothing; while the API is down it answers 503. It takes about 55 MB, and LiteSpeed starts it again within a second when it stops. It also stops it after five minutes without a request and says so in `relay/stderr.log` (`no request in 300 seconds, exit`): that is no error.

Every push to `main` (and "Run workflow" on `main`) runs CI, then:

1. `package` builds `weatherhub-release.tgz` with `scripts/deploy/pack.sh`: `api/` (`pnpm deploy --prod`) and `web/` (`nuxt generate` plus the `.htaccess` templates, with the hashes of the scripts written into the pages filled in ([Security](security.md#headers)), and the Storybook build in `web/storybook/` with its own `.htaccess`: stories show in a frame of the same site, which the rest of the site denies). It builds in the working tree, like `pnpm build`.
2. `deploy` sends it with `scripts/deploy/push.sh`, unless the server already runs a newer commit (a re-run of an old workflow) or nothing the release is built from changed since the deployed commit (a docs-only merge) and that release passed the smoke test. "Run workflow" deploys anyway. On the server `remote.sh deploy` unpacks it into `~/weatherhub/releases/<time>-<commit>/`, applies its database migrations (see below; on failure the running release stays), points `current` at it, restarts the API and waits until the new process logs that it listens and `/api/health` answers (200, or 503 while the database is down), then copies the front into the document root. If either step fails, the previous release comes back.
3. `scripts/deploy/smoke.sh` checks the live site: the root language redirect, pages, deep links, the manifests and the service worker of the installed app (type, no caching), the public Storybook and its framing header, `/api/health` with `"status":"ok"`, the OpenAPI document, a rejected invalid query (400), the HTTPS redirect (also under `/api`), the security headers and accounts: that they are on, that a request from another site is refused and, when Google or GitHub is on, the start of a sign-in there: its cookies and the way back. Wrong or missing account settings fail it, because a release may ask for more than the one before: the log of the API names the variable to correct in `shared/.env`. Switching Google or GitHub off there is fine. It never calls the weather source, so an Open-Meteo outage cannot roll back a deploy. If it passes, `remote.sh confirm` records the release as checked; if it fails, `remote.sh rollback` restores the previous release and the job fails.

The deploy secrets live in the GitHub environment `production` (Settings → Environments, deployment branches: `main` only), not in repository secrets: the repository is public. They are `SSH_HOST`, `SSH_PORT`, `SSH_USER`, `SSH_KEY` (the CI deploy key), `SSH_KNOWN_HOSTS` (the output of `ssh-keyscan -p <port> <host>`, so lines start with `[host]:port`) and `DEPLOY_BASE_URL` (`https://<host>`). The deploy key may run `remote.sh` only. A release still runs as the account's user, so the key is as sensitive as the account.

## Database migrations

`apps/api/src/db/schema.ts` is the schema; `pnpm --filter @weatherhub/api db:generate` writes a migration for each change into `apps/api/drizzle/`, and CI (`db:check`) fails when the two disagree. A deploy runs `ensure-api.sh migrate`, which runs the release's `dist/migrate.js` with the API's `node`, heap flags and `shared/.env`. It prints one line, `migrate: done` or `migrate: failed (<error code>)`, never the connection details. That happens before `current` switches, while the old API still serves, so the rules are:

- **Migrations only add.** New tables, columns with a default or nullable, indexes. The old release must keep working on the new schema, and a rollback does not undo a migration. Renaming or dropping takes two releases: first stop using the old thing, then remove it.
- **Every statement can run twice.** MariaDB does not roll back DDL, so a migration cut off halfway has applied some statements and is not recorded. Edit the generated SQL to `CREATE TABLE IF NOT EXISTS`, `CREATE INDEX IF NOT EXISTS` and `ADD COLUMN IF NOT EXISTS`. `db:check` refuses those three without `IF NOT EXISTS`, and migrations whose `when` is not newer than the previous one (drizzle would skip them); any other kind of statement (a foreign key, a unique key, a data update) needs the same care by hand.

When a deploy fails with `remote: migrations failed`, the old release keeps running. Fix the cause (the error code says which: a missing privilege, the database down, a statement MariaDB rejects) and deploy again: applied statements are skipped thanks to `IF NOT EXISTS`. If a statement can never succeed, fix it in the migration itself, which production has not recorded yet (only a finished migration lands in `__drizzle_migrations`), and deploy that commit. Never edit a migration that production has already recorded.

## Place names (GeoNames)

`/api/places/nearest` reads the `geo_places` table: id, name, country, point and population of about 270,000 populated places, from the GeoNames dumps `cities500.zip` (the world, 500 people and up) and `PL.zip` (every Polish village), without abandoned, historical and destroyed places and without parts of towns. A district of a Polish city with powiat rights (Kraków, Warszawa) is named after its city. The names a page shows come from Open-Meteo by the id, as for any other place.

`dist/geonames-import.js` downloads both dumps, loads them into a work table and swaps it in at once; it prints one line, `geonames: imported <n> places`, `geonames: skipped (the table has places)` or `geonames: failed (<code>)`. A deploy runs it with `--if-empty` after the migrations (`ensure-api.sh geonames`), so only the first deploy downloads anything (and the first after the `population` column came, which the table's rows still lack); a failed import is logged and the deploy goes on, with "My location" instead of a name until the next one. GeoNames changes slowly: refresh by hand every few months, on the server from `current/api`, with the same `node`, heap flags and `--env-file=../../shared/.env` as `ensure-api.sh`, and without `--if-empty`. Locally: `ddev exec "cd apps/api && node dist/geonames-import.js"`.

## Server layout

```
~/weatherhub/
  bin/remote.sh, bin/ensure-api.sh   installed by scripts/deploy/install-server.sh
  relay/app.cjs                      the relay, installed by it too; LiteSpeed adds stderr.log and tmp/
  run/api.sock                       where the API listens; run/ is open to our account only
  shared/.env                        PORT=<35100-35599>, DATABASE_URL and the account settings (chmod 600)
  shared/deploy.conf                 WEB_DIR=<document root> and NODE_BIN=<node 24 binary>
  releases/<time>-<commit>/          the newest 3, plus the one named by previous if not among them (.passed: passed smoke.sh once)
  current -> releases/...            the running release; previous names the one before
  checked                            the last release that passed smoke.sh
  logs/api.log                       API and watchdog log, rotated at 5 MB
```

`ensure-api.sh check` runs from cron every 15 minutes (the host advises against running it every minute). It starts the API when it is not running, and restarts it after three checks in a row without an answer or when it uses more than 256 MB, so a dead process is back within 15 minutes and a hung one within 45. It never starts the API while something else answers at its address.

`shared/.env` and `shared/deploy.conf` are plain `KEY=value` lines, read without a shell: no quotes, no `export`, no comments after a value. After a change, run `weatherhub/bin/remote.sh restart` with your own key: it restarts the API and writes the `.htaccess` files again.

**Going back to the port.** Releases from before the relay listen on `127.0.0.1:$PORT`, so `PORT` stays in `shared/.env`, and a rollback to one of them brings the port and its proxy rule back by itself (LiteSpeed follows within about five seconds). If something else holds the port by then, the rollback refuses and the newer release keeps running: put another `PORT` into `shared/.env` and roll back again. If the host ever stops running the relay, do the same with a new release: delete `scripts/deploy/htaccess-api` (and everything about `web/api` in `pack.sh`) and put `RewriteRule ^api(/.*)?$ http://127.0.0.1:__API_PORT__/api$1 [P,L]` after the HTTPS rule in `scripts/deploy/htaccess`. The server scripts follow the release and need no change. When a deploy or a rollback between the two is cut off half-way, run it again: the watchdog restarts the API where the current release listens, but only a deploy, a rollback or `remote.sh restart` publishes the `.htaccess` files. Do not leave accounts switched on over the port.

**Going back to a release before 2.4.1.** It cannot read the password hashes that 2.4.1 and later write, also when `push.sh` rolls back by itself: whoever signed up, set a password or signed in with one meanwhile needs a new password by mail (Google and GitHub are not affected).

**Going back to a release before 2.6.0.** Its privacy page says that we do not keep the name of the browser, and its export leaves it out. Clear the names that are already there: `UPDATE sessions SET device = NULL;`. They come back by themselves with a newer release.

**Going back to a release before 2.8.0.** Someone who has chosen what notifications are about before saving a place has a row of version 0, over which an older release cannot save. Delete these rows, which hold only that choice: `DELETE FROM account_data WHERE version = 0;`. Every hour the older release also deletes the sessions that have run out, and with them the notifications of people who have not been here for 30 days; they have to turn them on again.

**Going back to a release before 2.9.0.** An account with a planner tile on its dashboard cannot be read by 2.8.0 or older: `GET /api/account/data` answers 500 for it, so nothing of that account reaches its devices. The builds between that tag and `v2.9.0`, from commit `2339595` on (the name of a release ends with its commit), can read it. `remote.sh rollback` from `v2.9.0` goes to the last of these. Once a newer release has taken its place as the release before, take the planner tile back with a new release instead: a revert of the pull request that added it (#111) on `main` leaves the API able to read it. The pages of all these builds do not show the tile, though, and once the layout is saved there (someone changes it, or opens the dashboard in the other language and it learns the names), it is gone from the account; so it is with a tab left open since before 2.9.0. It can be added again.

**Going back to a release without a service worker** (`v2.6.0` and older). The builds made between that tag and `v2.7.0` still call themselves 2.6.0 but have one already, so look for `sw.js` in the release and not at its version; with such a build the site keeps working offline. Without one, browsers keep the service worker they have: the old release answers `/sw.js` with the app shell, which they refuse. That does no harm. With a connection the service worker takes every page and every answer of the API from the server, so people see the older release at once; only without a connection, or when it does not answer in five seconds, do they get the newer shell. What was kept of the API's answers comes as a failure (504), so the older release does not show old data as new. It does not delete them at a sign-out, though: if that matters, take the service worker out instead (below).

**Taking the service worker out of browsers.** Should it ever do harm, let in the rule that waits in `scripts/deploy/htaccess` (`RewriteRule ^sw\.js$ /sw-off.js [L]`) and deploy. Each browser gets `sw-off.js` on its next visit; it removes itself and deletes everything the site kept for offline use. The smoke test cannot tell which script comes back, so look yourself: `curl -s https://<site>/sw.js | head -1` shows the comment of `sw-off.js`. The rule has to stay for as long as such browsers may come back. It is a part of the release, so going back to an older one takes it out again.

**Closing accounts in an emergency.** Remove the values of `GOOGLE_*`, `GITHUB_*` and `MAIL_*` from `shared/.env` and run `remote.sh restart`: nobody can sign in any more, and deploys still pass. Those who are signed in keep their account and can download its data; deleting it needs a fresh sign-in, so until the ways to sign in are back, do that by hand for whoever asks. Leave `APP_ORIGIN` and `AUTH_SECRET`: without them every account answers 503 and every deploy rolls back. Never go back to a release from before accounts were public: its privacy page says there are none, while the database keeps them. Take a bad change back with a new release.

## One-time setup

With your own SSH key (`SSH_HOST`, `SSH_PORT`, `SSH_USER` set):

1. Create the database and its user in the panel, then set its character set: `ALTER DATABASE <name> CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci` (the server default is utf8mb3). A user the panel creates for `localhost` only connects through the socket: see `apps/api/.env.example`.
2. `scripts/deploy/install-server.sh` creates `~/weatherhub/` and installs the server scripts and the relay. Run it again whenever `scripts/deploy/server/` changes: CI checks that the installed scripts match the repo and refuses to deploy otherwise.
3. Write `~/weatherhub/shared/.env` and `~/weatherhub/shared/deploy.conf` (see `apps/api/.env.example`) and create an empty `.weatherhub-deploy` file in the document root. `remote.sh` refuses to sync into a directory without it.
4. Add the cron line `*/15 * * * * $HOME/weatherhub/bin/ensure-api.sh check >/dev/null 2>&1`, with `$HOME` written out. DirectAdmin keeps the crontab in sync both ways on this host, so `crontab -e` and the panel's cron page both work; `remote.sh status` reports whether the line is there, and `push.sh` warns when it is not.
5. Add the nightly climate fill: `30 2 * * * $HOME/weatherhub/bin/ensure-api.sh climate-fill >/dev/null 2>&1`, with `$HOME` written out. 02:30 Polish time is after midnight UTC all year, so the run starts a fresh budget day; it takes about an hour, and up to two while the climate archive is being filled (the first week).
6. Add the CI deploy key to `~/.ssh/authorized_keys` as `restrict,command="$HOME/weatherhub/bin/remote.sh" ssh-ed25519 <key>`, with `$HOME` written out.

A manual deploy, for example the first one, is `scripts/deploy/pack.sh release.tgz` followed by, with the same `SSH_*` variables, `DEPLOY_BASE_URL=https://<host> scripts/deploy/push.sh release.tgz "$(git rev-parse HEAD)"`; add `DEPLOY_FORCE=1` to deploy a commit that is already deployed.
