# WeatherHub

[![CI](https://github.com/LukaszLasota/weather-app/actions/workflows/ci.yml/badge.svg)](https://github.com/LukaszLasota/weather-app/actions/workflows/ci.yml)

Weather and climate from open public data, in Polish and English: forecasts for anywhere in the world, air quality, how the last days compare with the 1991–2020 normal, and, for Poland, official warnings, measured air quality and river levels, also on a map, and the climate of 21 cities since 1940. A full-stack portfolio project with the emphasis on the front end.

**Live:** [weatherhub.darqha.vot.pl](https://weatherhub.darqha.vot.pl/pl/) · [Storybook](https://weatherhub.darqha.vot.pl/storybook/)

## Built with

[![Tech](https://skillicons.dev/icons?i=vue,nuxtjs,nestjs,ts,tailwind,vitest,pnpm,githubactions)](#built-with)

![MariaDB](https://img.shields.io/badge/MariaDB-10.6-003545?logo=mariadb&logoColor=white)
![Drizzle](https://img.shields.io/badge/Drizzle-ORM-C5F74F?logo=drizzle&logoColor=black)
![ECharts](https://img.shields.io/badge/ECharts-6-AA344D?logo=apacheecharts&logoColor=white)
![MapLibre](https://img.shields.io/badge/MapLibre-6-396CB2?logo=maplibre&logoColor=white)
![Zod](https://img.shields.io/badge/Zod-4-3E67B1?logo=zod&logoColor=white)
![Reka UI](https://img.shields.io/badge/Reka_UI-2-10B981)
![Playwright](https://img.shields.io/badge/Playwright-1.66-2EAD33)

- **Front end:** Nuxt 4 (Vue 3, Composition API, TypeScript) generated as static pages, a service worker (Workbox), Pinia, `@nuxtjs/i18n`, Tailwind CSS 4 with its own tokens, Reka UI primitives, ECharts, MapLibre GL.
- **API:** NestJS on Express, Drizzle with MariaDB, Zod schemas shared with the front end and turned into OpenAPI.
- **Data:** Open-Meteo (forecasts, search, air quality, ERA5 archive), IMGW-PIB (Polish warnings and river gauges), GIOŚ (Polish air quality stations), NASA POWER, GeoNames, OpenFreeMap (the map's background). None of them needs an API key.
- **Repo:** a pnpm workspace: `apps/web`, `apps/api`, `packages/shared`.

## What it does

- **Forecast** for any place: now, the next 48 hours as a chart, 16 days, sunrise and sunset; search in Polish or English.
- **My location**, rounded to about 1 km and named after the nearest town or village (about 270,000 places from GeoNames).
- **Climate:** today and the last 30 days against the 1991–2020 normal of each calendar day, with records and totals. Normals come from 30 years of ERA5 reanalysis, with NASA POWER standing in while a place is being prepared.
- **Climate since 1940** for the 21 cities of the map: the mean temperature of every year with its trend, the records, and a page that compares two cities. A nightly job downloads about three cities a night, inside the free limits; a city that is not complete yet says how many of its years are there.
- **Warnings** of the Polish weather service (IMGW) on the page of a place, by its county, and as a badge on your saved places; the event, level and hours also in English.
- **Air and rivers:** the European air quality index for any place; in Poland also the nearest measuring station within 10 km and the nearest river gauge within 20 km, with its warning and alarm levels.
- **Map** of Poland, one layer at a time: the weather in 21 cities hour by hour for two days, with a slider that can play, and a click anywhere shows the weather there now; the warnings by county; 289 air quality stations; 600 river gauges. Each layer is also a list or a table beside the map, and these work without WebGL.
- **A dashboard of your own:** up to 12 tiles of eight kinds, each for a place you choose, arranged by dragging or with the keyboard alone.
- **An account, if you want one:** sign in with Google, GitHub or a password, and your saved places, dashboard, units and theme follow you to other devices. You can see where you are signed in and end it, download your data and delete the account. Without one they stay in the browser.
- **An app on your screen, also without a connection:** install the site on a phone or a computer. Without a network the places you looked at last and the dashboard still open, with the time of their data; warnings are never shown from the copy.
- **Notifications, with an account:** a phone or a computer that turns them on gets each new IMGW warning for the places you pick, quiet at night unless it is the highest level, and once an evening tomorrow's frost, heat, gales or heavy rain. They come when the site is closed, too.
- **Accessible:** WCAG 2.1 AA as the target: keyboard use everywhere, visible focus, live regions for loading and errors; every chart can be read as a table, and whole pages are checked with axe in tests.

## Architecture

```mermaid
flowchart LR
  B[Browser] --> W[Web server<br/>static Nuxt pages]
  B -->|map page only| OF[OpenFreeMap]
  W -->|"/api, same origin,<br/>over a private socket"| A[NestJS API<br/>one Node process]
  A --> D[(MariaDB<br/>cache, budget, normals,<br/>places, accounts)]
  A -->|keyless, cached| OM[Open-Meteo]
  A -->|keyless, cached| PL[IMGW, GIOŚ]
  A -->|keyless, stored for good| NP[NASA POWER]
  B -->|sign-in| GG[Google, GitHub]
  A -->|sign-in, photo| GG
  C[cron] -->|watchdog| A
  C -->|nightly| F[climate fill script]
  F --> D
  F --> OM
  G[GitHub Actions] -->|CI, then deploy over SSH| W
  G -->|release, migrations| A
  GN[GeoNames dumps] -->|import on first deploy| D
```

The front end gets all its data from our own API, at `/api` on the same address, and only the map page loads its background from OpenFreeMap. Our API needs no CORS, and there are no keys in the browser. The API answers from a cache (in the database, or in memory for the lists of IMGW) and calls a source only when it has to, within half of Open-Meteo's free limits.

## Decisions

- **A modular monolith, not microservices.** The API is one NestJS process with one database and one deploy: code split by area (forecast, places, climate, warnings, air, rivers), with the shared parts (cache, call budget, Open-Meteo client, database) as Nest modules; microservices would add network calls, separate deploys and partial failures without a team or a load that needs parts scaled apart.
- **Static Nuxt, no SSR.** The site runs on shared hosting next to other sites: static files plus one small Node process are cheap and fast.
- **Own design system** on Reka UI and Tailwind tokens, no component library: every component is built and tested here, and the base components have Storybook stories, public at `/storybook/` on the live site.
- **Free sources, used carefully.** A database cache with stale-while-revalidate, a call budget, and per-client limits keep the app within the free tiers.
- **Offline as a fallback, never as a source.** Pages and data come from the server; the service worker's copy opens only when it does not answer: without a network, or after a few seconds of silence. The service worker hands out old answers as failures, so no code can take them for news, and keeps nothing about an account.
- **No Redis or queue service.** The climate preparation queue lives in memory and the nightly fill runs from cron, which fits one process on shared hosting.
- **Sessions that can be ended.** Better Auth behind our own routes: the session is a row in the database, the browser has only its random key in a `__Host-` cookie that scripts cannot read, and we keep no keys to anyone's Google or GitHub account.
- **One warning, one notification.** The API runs through a deployment as two processes, so a device's row is locked and what it is told of is written down before the message goes. Messages are standard Web Push, encrypted for one browser, with no notification service in between.
- **One schema per contract.** Zod schemas in `packages/shared` validate requests and responses, type the front end and build the OpenAPI document.

## Run locally

Requires Node 24.15+, pnpm and [DDEV](https://ddev.com/).

```sh
pnpm install
ddev start   # front end, API and MariaDB 10.6 at https://weatherhub.ddev.site
ddev exec 'until curl -s localhost:3001/api/health >/dev/null; do sleep 2; done'   # wait for the API's first build
ddev exec pnpm --filter @weatherhub/api db:migrate        # create the tables
ddev exec pnpm --filter @weatherhub/api geonames:import   # optional: names for "My location"
```

Checks: `pnpm lint`, `pnpm type-check`, `pnpm test`, `pnpm build`. Storybook: `pnpm --filter @weatherhub/web storybook`.

## Quality

Every pull request runs lint, type-check, over 2,300 Vitest tests with coverage (shared code, API and front end, axe included, API integration tests against MariaDB 10.6), the build, the Storybook build, a dependency audit, and Playwright end-to-end tests on the static build: search and save a place, signing in and what two devices share, a dashboard arranged with a mouse, a finger and the keyboard, My location, the climate page, the comparison of two cities, the warnings, air and rivers of a place, every layer of the map, the site without a connection, the language switch, and axe on every page in both themes, on a desktop and a phone viewport. A separate workflow, started by hand for larger changes, adds an advisory AI review. A merge to `main` that changes the app deploys, runs a smoke test against the live site and rolls back if it fails.

Lighthouse on the live site (the median of three runs each, of ten for a place; the dashboard, start, place and map pages on 2026-12-28, the climate and sign-in pages on 2026-12-25, the comparison and every map layer on 2026-12-24): accessibility and best practices 100 everywhere, SEO 100 on every page meant for search engines; performance 89–100 on a phone and 99–100 on a desktop. The pre-release audit (keyboard, reflow at 320 px, text at 200%, the accessibility tree) is in [docs/accessibility.md](docs/accessibility.md).

## Documentation

- [API](docs/api.md): routes, errors, caching and the call budget, climate normals
- [Operations](docs/operations.md): logs, live counters, scaling
- [Security](docs/security.md): headers, passwords, sessions, and the known gaps
- [Sign-in providers](docs/sign-in-providers.md): setting up Google and GitHub
- [Deployment](docs/deployment.md): CI deploy, migrations, GeoNames, server layout
- [Development](docs/development.md): setup, DDEV, front-end structure, languages
- [Accessibility](docs/accessibility.md): how WCAG 2.1 AA is checked, and the audit

## History

The first version (a Vue 3 SPA with Firebase and OpenWeatherMap, 2023) is kept under the [`v1`](https://github.com/LukaszLasota/weather-app/tree/v1) tag.

## Data sources

Weather data by [Open-Meteo](https://open-meteo.com/) (CC BY 4.0). Air quality forecast generated using Copernicus Atmosphere Monitoring Service information (CAMS), through Open-Meteo. Warnings and river levels: Instytut Meteorologii i Gospodarki Wodnej – Państwowy Instytut Badawczy (IMGW-PIB); the data have been processed. Air quality stations: Główny Inspektorat Ochrony Środowiska (GIOŚ); the measurements are preliminary, not yet verified. County borders: the State Register of Borders (PRG) of GUGiK, simplified. Climate normals generated using Copernicus Climate Change Service information (ERA5). Stand-in normals obtained from the NASA Langley Research Center (LaRC) POWER Project funded through the NASA Earth Science/Applied Science Program. Place names from [GeoNames](https://www.geonames.org/) (CC BY 4.0). Map background by [OpenFreeMap](https://openfreemap.org/), © [OpenMapTiles](https://www.openmaptiles.org/), data from [OpenStreetMap](https://www.openstreetmap.org/copyright).
