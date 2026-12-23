import type { NearestGauge, NearestGaugeResponse } from '@weatherhub/shared'

export const RIVERS_NOW = Date.parse('2026-12-23T12:00:00Z')

/** The Wisłoka in Mielec: well under its warning level, 18 cm lower than a day ago. */
export function gaugeFixture(
  change: Partial<NearestGauge> = {},
  now: number = RIVERS_NOW
): NearestGauge {
  return {
    id: '150210120',
    name: 'Mielec 2',
    river: 'Wisłoka',
    latitude: 50.2903,
    longitude: 21.4075,
    voivodeship: '18',
    warningLevel: 480,
    alarmLevel: 650,
    distanceKm: 1.2,
    reading: {
      level: 232,
      measuredAt: new Date(now - 20 * 60_000).toISOString(),
      state: 'normal',
      change24h: -18
    },
    ...change
  }
}

export function nearestGaugeFixture(
  gauge: NearestGauge | null = gaugeFixture(),
  { stale = false, now = RIVERS_NOW } = {}
): NearestGaugeResponse {
  return { fetchedAt: new Date(now).toISOString(), stale, gauge }
}
