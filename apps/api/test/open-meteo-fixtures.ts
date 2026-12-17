import { readFileSync } from 'node:fs'

/** Open-Meteo responses recorded once with curl on 2026-12-17 (Kraków, grid 50.1, 19.9). */
export type FixtureName = 'current-krakow' | 'forecast-krakow' | 'search-krakow-pl' | 'search-empty'

/** A recorded response body, parsed. Test-only. */
export function fixture(name: FixtureName): unknown {
  return JSON.parse(
    readFileSync(new URL(`../src/open-meteo/__fixtures__/${name}.json`, import.meta.url), 'utf8')
  )
}
