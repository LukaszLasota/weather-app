import { readFileSync } from 'node:fs'

/**
 * Open-Meteo responses recorded with curl (Kraków, grid 50.1, 19.9): on
 * 2026-12-17, and on 2026-12-18 for `current-krakow` (with wind gusts) and
 * `get-place-krakow-pl`. On 2026-12-29 `forecast-krakow` got its three columns
 * for the planner, for the same hours, and `air-krakow` was recorded with 72.
 * On 2026-12-30 its hours got a 49th, made up: the API asks for one more.
 */
export type FixtureName =
  | 'air-krakow'
  | 'current-krakow'
  | 'forecast-krakow'
  | 'search-krakow-pl'
  | 'search-empty'
  | 'get-place-krakow-pl'

/** A recorded response body, parsed. Test-only. */
export function fixture(name: FixtureName): unknown {
  return JSON.parse(
    readFileSync(new URL(`../src/open-meteo/__fixtures__/${name}.json`, import.meta.url), 'utf8')
  )
}
