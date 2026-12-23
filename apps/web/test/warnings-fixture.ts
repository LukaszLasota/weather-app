import type { County, HydroWarning, MeteoWarning, WarningsResponse } from '@weatherhub/shared'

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

/** Rivers rising on the Soła (12, the voivodeship of Kraków) and on the Oder (24). */
export function riseFixture(
  change: Partial<HydroWarning> = {},
  now: number = WARNINGS_NOW
): HydroWarning {
  return {
    id: 'Krakowie-7',
    event: 'Gwałtowne wzrosty stanów wody',
    level: 1,
    probability: 80,
    from: hours(-1, now),
    to: hours(5, now),
    publishedAt: hours(-3, now),
    text: 'Możliwe są wzrosty stanów wody.',
    comment: null,
    areas: [
      { voivodeship: '12', description: 'zlewnia Soły' },
      { voivodeship: '24', description: 'zlewnia górnej Odry' }
    ],
    ...change
  }
}

/** A drought on the Raba: no level, until further notice. */
export function droughtFixture(
  change: Partial<HydroWarning> = {},
  now: number = WARNINGS_NOW
): HydroWarning {
  return {
    ...riseFixture({}, now),
    id: 'Krakowie-3',
    event: 'Susza hydrologiczna',
    level: null,
    from: hours(-240, now),
    to: null,
    text: 'Spodziewane są dalej niskie przepływy wody.',
    comment: 'Uwaga o suszy.',
    areas: [{ voivodeship: '12', description: 'zlewnia Raby' }],
    ...change
  }
}

export function warningsFixture(
  warnings: MeteoWarning[] = [warningFixture()],
  {
    stale = false,
    complete = true,
    now = WARNINGS_NOW,
    rivers = []
  }: { stale?: boolean; complete?: boolean; now?: number; rivers?: HydroWarning[] } = {}
): WarningsResponse {
  const fetchedAt = hours(stale ? -1 : 0, now)
  const list = { fetchedAt, stale, complete }
  return { meteo: { ...list, warnings }, hydro: { ...list, warnings: rivers } }
}
