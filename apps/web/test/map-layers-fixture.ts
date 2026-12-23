import type { AirStationsResponse, CountyArea, RiversResponse } from '@weatherhub/shared'
import { gaugeFixture, RIVERS_NOW } from './rivers-fixture'

/** Three gauges: the Wisłoka under its levels, the Brynica over the first, one without a reading. */
export function riversFixture(now: number = RIVERS_NOW, stale = false): RiversResponse {
  const { distanceKm: _, ...mielec } = gaugeFixture({}, now)
  const measuredAt = mielec.reading!.measuredAt
  return {
    fetchedAt: new Date(now).toISOString(),
    stale,
    gauges: [
      mielec,
      {
        ...mielec,
        id: '2',
        name: 'Brynica',
        river: 'Brynica',
        latitude: 50.5,
        longitude: 19,
        voivodeship: '24',
        warningLevel: 180,
        alarmLevel: 220,
        reading: { level: 186, measuredAt, state: 'warning', change24h: 12 }
      },
      { ...mielec, id: '3', name: 'Cisna', river: 'Solinka', latitude: 49.2, reading: null }
    ]
  }
}

/** Stations with a bad, a good and no index. */
export function airStationsFixture(now: number = RIVERS_NOW, stale = false): AirStationsResponse {
  const measuredAt = new Date(now - 3_600_000).toISOString()
  const station = { latitude: 50.06, longitude: 19.93, voivodeship: '12' } as const
  return {
    fetchedAt: new Date(now).toISOString(),
    stale,
    stations: [
      { ...station, id: 1, name: 'Kraków, Aleja', reading: { index: 1, measuredAt } },
      { ...station, id: 2, name: 'Rybnik', voivodeship: '24', reading: { index: 4, measuredAt } },
      { ...station, id: 3, name: 'Tarnów', reading: null }
    ]
  }
}

const square = (west: number, south: number): CountyArea['polygons'] => [
  [
    [
      [west, south],
      [west + 1, south],
      [west + 1, south + 1],
      [west, south + 1],
      [west, south]
    ]
  ]
]
/** Kraków, the Mielec county and Warsaw, as squares. */
export const AREAS: CountyArea[] = [
  { code: '1261', name: 'Kraków', polygons: square(19.5, 49.6) },
  { code: '1811', name: 'mielecki', polygons: square(21, 50) },
  { code: '1465', name: 'Warszawa', polygons: square(20.6, 51.8) }
]
