import type { MapCitiesResponse, MapCityForecast } from '@weatherhub/shared'

const HOUR_MS = 3_600_000
/** 15:00 in Poland on Wednesday, 23 December 2026: the first hour of the fixture. */
export const MAP_START = Date.parse('2026-12-23T14:00:00Z')

const localHour = (at: number, offset: number) =>
  new Date(at + offset * 1000).toISOString().slice(0, 16)

/** A city with 48 hours from `start`: the temperature rises by 0.5 °C an hour, it rains every third. */
export function mapCity(
  id: number,
  name: string,
  latitude: number,
  longitude: number,
  first = 2.4,
  start = MAP_START,
  utcOffsetSeconds = 3600
): MapCityForecast {
  return {
    id,
    name,
    latitude,
    longitude,
    forecast: {
      utcOffsetSeconds,
      hourly: Array.from({ length: 48 }, (_, i) => ({
        time: localHour(start + i * HOUR_MS, utcOffsetSeconds),
        temperature: first + i / 2,
        precipitation: i % 3 === 1 ? 0.2 : 0,
        weatherCode: 3
      }))
    }
  }
}

/** Three cities as GET /api/map/cities sends them; Toruń has no forecast now. */
export function mapFixture(
  change: (body: MapCitiesResponse) => void = () => {},
  start = MAP_START
): MapCitiesResponse {
  const body: MapCitiesResponse = {
    cities: [
      mapCity(756135, 'Warszawa', 52.22977, 21.01178, -1.6, start),
      mapCity(3094802, 'Kraków', 50.06143, 19.93658, 2.4, start),
      { id: 3083271, name: 'Toruń', latitude: 53.01375, longitude: 18.59814, forecast: null }
    ],
    meta: { fetchedAt: '2026-12-23T14:05:00.000Z', stale: false }
  }
  change(body)
  return body
}

/** A marker's name for screen readers: its text, without the hidden rain line. */
export function markerName(button: Element) {
  return [...button.children]
    .filter((part) => !part.classList.contains('invisible'))
    .map((part) => part.textContent!.trim())
    .join(' ')
    .replaceAll('\u00a0', ' ')
}
