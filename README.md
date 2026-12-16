# WeatherHub

A weather app in Polish and English, with forecasts for the whole world and extra data for places in Poland. A full-stack portfolio project with the emphasis on the front end.

Work in progress. The first version (Vue 3 SPA with Firebase and OpenWeatherMap, 2023) is kept under the [`v1`](https://github.com/LukaszLasota/weather-app/tree/v1) tag.

## Stack

- `apps/web`: Nuxt 4 with Tailwind CSS 4, built as a static site
- `apps/api`: NestJS (Express) with MySQL/MariaDB through Drizzle
- `packages/shared`: types and helpers shared by both
- Weather data from [Open-Meteo](https://open-meteo.com/), no API keys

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
