# WeatherHub

A weather app in Polish and English, with forecasts for the whole world and extra data for places in Poland. A full-stack portfolio project with the emphasis on the front end.

Work in progress. The first version (Vue 3 SPA with Firebase and OpenWeatherMap, 2023) is kept under the [`v1`](https://github.com/LukaszLasota/weather-app/tree/v1) tag.

## Stack

- `apps/web`: Nuxt 4, built as a static site (coming next)
- `apps/api`: NestJS with MySQL/MariaDB through Drizzle (coming next)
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
