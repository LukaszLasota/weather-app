import type { MapCitiesResponse, MapCityForecast, MapHour } from '@weatherhub/shared'
import { coordsSlug, parsePlaceSlug } from './place-slug'

const HOUR_MS = 3_600_000
/** The slider's hours: the current one and the 47 after it. */
export const MAP_HOURS = 48

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isHour = (hour: unknown) =>
  isObject(hour) &&
  typeof hour.time === 'string' &&
  (['temperature', 'precipitation'] as const).every(
    (key) => hour[key] === null || typeof hour[key] === 'number'
  )

const isCity = (city: unknown) =>
  isObject(city) &&
  typeof city.id === 'number' &&
  typeof city.name === 'string' &&
  typeof city.latitude === 'number' &&
  typeof city.longitude === 'number' &&
  (city.forecast === null ||
    (isObject(city.forecast) &&
      typeof city.forecast.utcOffsetSeconds === 'number' &&
      Array.isArray(city.forecast.hourly) &&
      city.forecast.hourly.every(isHour)))

/**
 * Whether an answer has the shape the map reads (the API's schema is in
 * @weatherhub/shared; zod stays out of the page bundle).
 */
export function isMapCities(body: unknown): body is MapCitiesResponse {
  return (
    isObject(body) &&
    isObject(body.meta) &&
    typeof body.meta.stale === 'boolean' &&
    Array.isArray(body.cities) &&
    body.cities.every(isCity)
  )
}

/** A step of the slider: the instant, and the clock time to show for it. */
export interface MapTime {
  at: number
  local: string
}

// "YYYY-MM-DD HH:mm" on Poland's clocks.
const POLISH_TIME = new Intl.DateTimeFormat('sv-SE', {
  timeZone: 'Europe/Warsaw',
  dateStyle: 'short',
  timeStyle: 'short'
})
/** The Polish clock time of an instant, right also after a clock change within the 48 hours. */
const polishTime = (at: number) => POLISH_TIME.format(at).replace(' ', 'T')

/** The instant of a city's local hour: its offset holds for its whole list. */
const instantOf = (time: string, utcOffsetSeconds: number) =>
  Date.parse(`${time}:00Z`) - utcOffsetSeconds * 1000

/**
 * The hours the slider offers: from the current one to the last one any city
 * has. Stale data starts in the past, so it gives fewer; none at all when
 * every city's hours are over.
 */
export function mapTimes(cities: readonly MapCityForecast[], now: number): MapTime[] {
  const forecasts = cities.flatMap(({ forecast }) => forecast ?? [])
  const last = Math.max(
    ...forecasts.map(({ hourly, utcOffsetSeconds }) => {
      const hour = hourly.at(-1)
      return hour ? instantOf(hour.time, utcOffsetSeconds) : -Infinity
    })
  )
  const times: MapTime[] = []
  for (
    let at = Math.floor(now / HOUR_MS) * HOUR_MS;
    at <= last && times.length < MAP_HOURS;
    at += HOUR_MS
  ) {
    times.push({ at, local: polishTime(at) })
  }
  return times
}

/** A city at one hour of the slider; `hour` is null without data for it. */
export interface MapCityValue {
  id: number
  name: string
  latitude: number
  longitude: number
  hour: Pick<MapHour, 'temperature' | 'precipitation'> | null
}

/** Every city's values at an instant, matched by time: the lists can start at different hours. */
export function cityValues(
  cities: readonly MapCityForecast[],
  at: number | undefined
): MapCityValue[] {
  return cities.map(({ id, name, latitude, longitude, forecast }) => {
    const hour = forecast?.hourly.find(
      ({ time }) => instantOf(time, forecast.utcOffsetSeconds) === at
    )
    return { id, name, latitude, longitude, hour: hour ?? null }
  })
}

/** The hour in the page address (`?h=5`): 0 when missing or unreadable, at most the last one. */
export function parseMapHour(value: unknown): number {
  if (typeof value !== 'string' || !/^\d+$/.test(value)) return 0
  return Math.min(Number(value), MAP_HOURS - 1)
}

/**
 * The place picked on the map from the page address, as a place page's
 * address: `?at=50.06,19.94` is `@50.06,19.94` (rounded like a click),
 * `?at=3094802` a city. Null when missing or not a place.
 */
export function parseMapPoint(value: unknown): string | null {
  if (typeof value !== 'string') return null
  const place = parsePlaceSlug(value.includes(',') ? `@${value}` : value)
  if (!place) return null
  return place.kind === 'id' ? String(place.id) : coordsSlug(place.lat, place.lon)
}

export type TemperatureBand = 'freezing' | 'cold' | 'mild' | 'warm' | 'hot'

/** The marker's colour band, from the whole degrees it shows; null without a temperature. */
export function temperatureBand(celsius: number | null): TemperatureBand | null {
  if (celsius === null || !Number.isFinite(celsius)) return null
  const shown = Math.round(celsius)
  if (shown < 0) return 'freezing'
  if (shown < 10) return 'cold'
  if (shown < 20) return 'mild'
  if (shown < 30) return 'warm'
  return 'hot'
}

/** A marker on the screen, in pixels: `x` is its middle, `y` its top. */
export interface MarkerBox {
  x: number
  y: number
  width: number
  height: number
}

const overlap = (a: MarkerBox, b: MarkerBox) =>
  Math.abs(a.x - b.x) < (a.width + b.width) / 2 && a.y < b.y + b.height && b.y < a.y + a.height

/** Which markers have room, the first ones in the list having priority. */
export function markersWithRoom(boxes: readonly MarkerBox[]): boolean[] {
  const placed: MarkerBox[] = []
  return boxes.map((box) => {
    if (placed.some((other) => overlap(box, other))) return false
    placed.push(box)
    return true
  })
}
