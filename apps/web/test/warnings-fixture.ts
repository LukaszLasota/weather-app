import type { County, MeteoWarning, WarningsResponse } from '@weatherhub/shared'

export const WARNINGS_NOW = Date.parse('2026-12-23T12:00:00Z')

const hours = (count: number, from: number) => new Date(from + count * 3_600_000).toISOString()

export const KRAKOW_COUNTY: County = { code: '1261', name: 'Kraków', voivodeship: '12' }
export const MIELEC_COUNTY: County = { code: '1811', name: 'mielecki', voivodeship: '18' }

/** Strong wind in Kraków and the Mielec county, in force for five hours more. */
export function warningFixture(
  change: Partial<MeteoWarning> = {},
  now: number = WARNINGS_NOW
): MeteoWarning {
  return {
    id: 'Sk1',
    event: 'Silny wiatr',
    level: 2,
    probability: 80,
    from: hours(-1, now),
    to: hours(5, now),
    publishedAt: hours(-3, now),
    text: 'Prognozuje się wystąpienie silnego wiatru.',
    comment: null,
    counties: ['1261', '1811'],
    ...change
  }
}

export function warningsFixture(
  warnings: MeteoWarning[] = [warningFixture()],
  { stale = false, now = WARNINGS_NOW } = {}
): WarningsResponse {
  const fetchedAt = hours(stale ? -1 : 0, now)
  return { meteo: { fetchedAt, stale, warnings }, hydro: { fetchedAt, stale, warnings: [] } }
}
