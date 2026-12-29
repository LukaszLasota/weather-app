import type { AirResponse } from '@weatherhub/shared'

export const AIR_NOW = Date.parse('2026-12-23T12:20:00Z')

/** Mielec: fair by the model, very good by the station 1.8 km away. */
export function airFixture(change: Partial<AirResponse> = {}, now: number = AIR_NOW): AirResponse {
  const hour = Math.floor(now / 3_600_000) * 3_600_000
  return {
    model: {
      time: new Date(hour).toISOString(),
      europeanAqi: 35,
      pm25: 12.5,
      pm10: 16.7,
      no2: 7.8,
      o3: 33
    },
    hours: Array.from({ length: 48 }, (_, i) => ({
      time: new Date(hour + i * 3_600_000).toISOString(),
      europeanAqi: 35
    })),
    station: {
      id: 10438,
      name: 'Mielec, ul. Biernackiego',
      latitude: 50.299128,
      longitude: 21.440942,
      voivodeship: '18',
      distanceKm: 1.8,
      reading: { index: 0, measuredAt: new Date(hour - 3_600_000).toISOString() }
    },
    ...change
  }
}
