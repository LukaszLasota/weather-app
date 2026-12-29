# Development

Working on the repository locally. Back to the [README](../README.md).

## Setup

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

## Local environment (DDEV)

[DDEV](https://ddev.com/) runs the front end and the API together with MariaDB 10.6, the database version used in production. Install the dependencies first, then start it:

```sh
pnpm install
ddev start
```

The database starts empty. The migration scripts run from the API's build, which the API's dev server writes on its first start, so wait until it answers (`ddev exec 'until curl -s localhost:3001/api/health >/dev/null; do sleep 2; done'`; if it is still waiting after a minute, `ddev logs` shows why the API did not start), then create the tables with `ddev exec pnpm --filter @weatherhub/api db:migrate`, and optionally load the place names for "My location" with `ddev exec pnpm --filter @weatherhub/api geonames:import`.

Dependencies are installed on the host (Linux or WSL, x64) and shared with the container; if DDEV was started before `pnpm install`, run `ddev restart`. Do not run the dev servers on the host while DDEV is running (`pnpm --filter @weatherhub/web dev` or `pnpm --filter @weatherhub/api start:dev`): they would share `apps/web/.nuxt` and `apps/api/dist` with the container.

The site is at https://weatherhub.ddev.site. If ports 80 and 443 are taken on your machine, DDEV uses other ports; `ddev describe` shows the URL. `ddev mysql` opens the database shell, and `ddev exec pnpm test:int` runs the tests that need the database.

Mail (confirming an address, a new password) goes nowhere: DDEV's Mailpit catches it, and `ddev mailpit` opens the inbox.

## End-to-end tests

`apps/web/e2e` runs Playwright (Chromium, a desktop and a phone viewport) against what production serves: the static build behind a small server with the rewrite rules of `scripts/deploy/htaccess`, and the API from its build on its own database. `fetch` in the API answers for Open-Meteo (the recorded Kraków responses, moved to today), NASA POWER (a made-up seasonal series), IMGW, GIOŚ and the sign-ins of Google and GitHub, so the tests need no network. Every run empties the database first. `page.route` does not see what goes through a service worker, so only `offline.e2e.ts` and `offline-data.e2e.ts` let it in.

```sh
pnpm build
pnpm --filter @weatherhub/web exec playwright install chromium   # once
E2E_DATABASE_URL="mysql://db:db@127.0.0.1:$(ddev describe -j | jq -r .raw.dbinfo.published_port)/weatherhub_e2e" pnpm test:e2e
```

DDEV creates the `weatherhub_e2e` database on start. The tests take ports 3100 (the site), 3101 (the API), 3102 and 3103 (a mail server that delivers nothing, and what it got), so stop anything else on them first. A failed test keeps a trace in `apps/web/e2e/test-results/` (`pnpm --filter @weatherhub/web exec playwright show-trace <file>`).

## Front end

`apps/web` is Nuxt 4 with Vue 3 (Composition API, `<script setup>`, TypeScript), generated as static pages (`nuxt generate`) and served next to the API.

- **Pages:** start (search, the current weather for your first saved place or the one you viewed last, your saved places), a place (warnings, now, the next 48 hours as a chart, the best hours to go out, 16 days, sun, air quality, the nearest river gauge), climate (the last 30 days and the week ahead against the 1991–2020 normal, and for the cities of the map every year since 1940), the climate of two of those cities side by side (`/en/climate/compare?a=<id>&b=<id>`), the planner (when it is best to run, cycle, walk, dry the laundry outside or have a barbecue in the next 48 hours: `utils/planner.ts` rates the hours in the browser, so it also works on a forecast kept for use offline), the dashboard (up to 12 tiles, each with its own place), the map (one layer at a time: the weather in 21 Polish cities at an hour picked with a slider, IMGW's warnings by county, the GIOŚ air stations, the IMGW river gauges; each also as a list or a table), the data sources, privacy, signing in and the account. A place's address is its GeoNames id plus a readable name (`/en/place/3094802-krakow`), or coordinates for your own position and for a point picked on the map.
- **Design system:** our own components (`components/ui`) on [Reka UI](https://reka-ui.com/) primitives and Tailwind CSS 4, with colour, spacing and type tokens in `assets/css/tokens.css`, a light and a dark theme, and self-hosted fonts (Inter, Space Grotesk). No component library on top.
- **Languages:** Polish and English through `@nuxtjs/i18n`, every page under `/pl/` or `/en/`; the messages of each language load as their own chunk.
- **State:** saved places (up to 20), the dashboard (up to 12 tiles) and the last place you looked at live in the browser (`localStorage`, Pinia), with no account; other tabs follow changes. Someone signed in has the list, the dashboard, the units and the theme in the account too (`stores/account-sync.ts`): the browser keeps a copy of what it last had in common with the account, so it can tell a place removed here from one added on another device, joins the two and saves the result. Without a network the changes wait in the browser. Of two layouts of the dashboard one counts as a whole, never a mix. Signing out takes the list and the dashboard out of the browser. The rules are pure functions in `utils/account-sync.ts`, tested on random runs of two devices with lost and late answers. Units (°C/°F, km/h, mph, m/s) and the theme are stored the same way.
- **Charts:** ECharts through `vue-echarts`, with a button that shows the same data as a table.
- **Map:** [MapLibre GL JS](https://maplibre.org/) on [OpenFreeMap](https://openfreemap.org/) tiles, loaded by the map page only. The city markers are our own buttons; the tiles are the one thing the browser loads from another service. A click on the map or on a marker opens a panel with the weather there; the hour, the place and the layer are kept in the address (`?layer=air`, `?h=5&at=50.06,19.94`, or a city's id). The counties and the stations are layers of MapLibre's own, since hundreds of buttons would be too heavy: the lists and tables under the map are the way to them by keyboard. The county borders load with the warnings only. Without WebGL 2 the page keeps the slider, the lists and the tables.
- **Installed app:** a manifest for each language (`public/manifest.*.webmanifest`, one `id`, so one app) and a service worker, `service-worker/sw.ts`, which `@vite-pwa/nuxt` builds with [Workbox](https://developer.chrome.com/docs/workbox) and the list of files to keep: the app shell, scripts, fonts and messages, about 0.5 MB, without the map and the chart library, which are kept once used. Pages always come from the server first; the copy opens when there is no answer, or none in five seconds. The module registers nothing itself (`composables/useServiceWorker.ts` does), and there is none under `pnpm dev`. The footer has the button that installs the app; on iOS it says how. `node scripts/make-icons.mjs` (in `apps/web`) draws the icons again after a change of the logo.
- **Without a connection:** the service worker also keeps the last answers about places (`utils/kept.ts` lists the addresses): 140 at most, for 48 hours. After a change in the shape of one of them, change the number in `ANSWERS_CACHE`: the old ones are then deleted. The network goes first here too, for eight seconds. What was kept comes with the status 504, which `apiGet` turns into a failure (`ApiFailure.kept`), so code that does not know about it cannot take it for news; `useApiData`, `useClimate` and `usePlaceForecast` show it as old data, for as long as each source allows, and ask again when the network is back, or a few times when there was one and our server was only slow. Warnings are never kept. After a first visit the page asks for its files and answers once more, because it loaded before the service worker was there.
- **Accessibility:** the target is WCAG 2.1 AA: keyboard use everywhere, visible focus, live regions for loading and errors, colour contrast checked in tests.
- **Tests:** Vitest with `@nuxt/test-utils` and happy-dom (`pnpm --filter @weatherhub/web test`), including axe-core checks of whole pages.
- **Storybook:** the `ui` components with their states, the climate views, the dashboard, the planner, and the parts of the map and the place page, `pnpm --filter @weatherhub/web storybook` (port 6006). It is also public at `/storybook/` on the live site (built by `scripts/deploy/pack.sh`). Served from the app's own origin, its preview gets storage that lasts only for the visit and no cookies (`.storybook/preview-head.html`), so the theme switch and the i18n module there cannot change a visitor's settings or language. Screenshots for `docs/screenshots` come from `node scripts/screenshots.mjs <base URL>` (run in `apps/web`, against the live site or a local build). The footer's Storybook link works only on a packed release: `pnpm dev` and the end-to-end static server have no `/storybook/`.

## Languages and addresses

Every page lives under `/pl/` or `/en/`, with the same path names in both languages (e.g. `/pl/place/3094802-krakow`). The bare `/` sends visitors to a language: the one they chose before (cookie `i18n_redirected`), else Polish when their browser lists Polish first, else English. The server does it with a 302 in `.htaccess`; `public/index.html` does the same in the browser where those rules do not run.
