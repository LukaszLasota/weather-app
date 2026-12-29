import {
  FORECAST_DAYS,
  FORECAST_HOURS,
  type ForecastDay,
  type ForecastResponse,
  type Place
} from '@weatherhub/shared'

/** Kraków as the API sends it: a city of the map, so the app knows where it is without asking. */
export const krakow: Place = {
  id: 3094802,
  name: 'Kraków',
  latitude: 50.06143,
  longitude: 19.93658,
  country: 'Polska',
  countryCode: 'PL',
  admin1: 'Małopolskie',
  admin2: null,
  timezone: 'Europe/Warsaw',
  population: 755050
}

/** A place the app does not know until the API says where it is. */
export const zakopane: Place = {
  ...krakow,
  id: 3080866,
  name: 'Zakopane',
  latitude: 49.29899,
  longitude: 19.94885,
  population: 27486
}

const pad = (n: number) => String(n).padStart(2, '0')

/** 17 to 31 December 2026 and 1 January 2027: 16 days from the 17th. */
const date = (i: number) => {
  const d = new Date(Date.UTC(2026, 11, 17 + i))
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`
}

/** A forecast fetched at 14:05 UTC on 17 December 2026 (15:05 in Kraków). */
export function forecastFixture(
  change: (forecast: ForecastResponse) => void = () => {}
): ForecastResponse {
  const forecast: ForecastResponse = {
    location: {
      latitude: 50.1,
      longitude: 19.9,
      elevation: 219,
      timezone: 'Europe/Warsaw',
      utcOffsetSeconds: 3600
    },
    current: {
      time: '2026-12-17T15:00',
      temperature: 6.8,
      apparentTemperature: 3.9,
      humidity: 81,
      precipitation: 0.2,
      weatherCode: 2,
      pressure: 1009,
      windSpeed: 24,
      windDirection: 270,
      windGusts: 52,
      isDay: true
    },
    hourly: Array.from({ length: FORECAST_HOURS }, (_, i) => ({
      time: `${date(Math.floor((15 + i) / 24))}T${pad((15 + i) % 24)}:00`,
      temperature: 5 + (i % 5),
      precipitationProbability: 10,
      precipitation: 0,
      weatherCode: 3,
      windSpeed: 15,
      apparentTemperature: 2 + (i % 5),
      humidity: 75,
      windGusts: 30
    })),
    daily: Array.from({ length: FORECAST_DAYS }, (_, i): ForecastDay => ({
      date: date(i),
      weatherCode: [3, 61, 0, 71][i % 4]!,
      temperatureMax: 7 - (i % 6),
      temperatureMin: -4 + (i % 5),
      precipitationSum: i % 4 === 1 ? 3.4 : 0,
      precipitationProbabilityMax: 40,
      sunrise: `${date(i)}T07:28`,
      sunset: `${date(i)}T15:41`,
      windSpeedMax: 24,
      windGustsMax: 52,
      uvIndexMax: 1
    })),
    meta: {
      currentFetchedAt: '2026-12-17T14:05:00.000Z',
      forecastFetchedAt: '2026-12-17T14:05:00.000Z',
      stale: false
    }
  }
  change(forecast)
  return forecast
}
