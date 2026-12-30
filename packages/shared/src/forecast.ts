import { z } from 'zod'
import { FORECAST_DAYS, FORECAST_HOURS } from './limits.js'
import { latitudeParam, longitudeParam } from './query.js'

/** GET /api/forecast query. */
export const forecastQuerySchema = z.object({
  lat: latitudeParam.meta({ description: 'Latitude, -90 to 90', example: '50.06' }),
  lon: longitudeParam.meta({ description: 'Longitude, -180 to 180', example: '19.94' })
})
export type ForecastQuery = z.infer<typeof forecastQuerySchema>

// A model can lack a value for a time or place: every measurement may be null.
const value = z.number().nullable()
const code = z.number().int().nullable()
/** Local time without a zone, as the source sends it with timezone=auto, e.g. 2026-12-17T11:00. */
const localTime = z.string()

/** The grid point the forecast is for (rounded coordinates, not the place itself). */
export const forecastLocationSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  elevation: value,
  timezone: z.string(),
  utcOffsetSeconds: z.number().int()
})
export type ForecastLocation = z.infer<typeof forecastLocationSchema>

/** Current conditions. Units: °C, %, mm, hPa, km/h, degrees; WMO weather codes. `windGusts` in km/h. */
export const forecastCurrentSchema = z.object({
  time: localTime,
  temperature: value,
  apparentTemperature: value,
  humidity: value,
  precipitation: value,
  weatherCode: code,
  pressure: value,
  windSpeed: value,
  windDirection: value,
  windGusts: value,
  isDay: z.boolean().nullable()
})
export type ForecastCurrent = z.infer<typeof forecastCurrentSchema>

/** Missing in what the API stored before it asked for it. */
const later = value.default(null)

/**
 * One of the next 48 hours, the one that begins at `time`: the temperature,
 * the humidity and the wind at its beginning; the precipitation, its
 * probability, the weather and the gusts during it.
 */
export const forecastHourSchema = z.object({
  time: localTime,
  temperature: value,
  precipitationProbability: value,
  precipitation: value,
  weatherCode: code,
  windSpeed: value,
  apparentTemperature: later,
  humidity: later,
  windGusts: later
})
export type ForecastHour = z.infer<typeof forecastHourSchema>

/** One of the next 16 days. */
export const forecastDaySchema = z.object({
  /** Local date, e.g. 2026-12-17. */
  date: z.string(),
  weatherCode: code,
  temperatureMax: value,
  temperatureMin: value,
  precipitationSum: value,
  precipitationProbabilityMax: value,
  sunrise: localTime.nullable(),
  sunset: localTime.nullable(),
  windSpeedMax: value,
  windGustsMax: later,
  uvIndexMax: value
})
export type ForecastDay = z.infer<typeof forecastDaySchema>

export const forecastResponseSchema = z.object({
  location: forecastLocationSchema,
  current: forecastCurrentSchema,
  // The source always sends 48 hours and 16 days for our parameters: anything
  // else is a broken response or cache entry, not a shorter forecast.
  hourly: z.array(forecastHourSchema).length(FORECAST_HOURS),
  daily: z.array(forecastDaySchema).length(FORECAST_DAYS),
  meta: z.object({
    /** ISO 8601 (UTC) times the two parts were fetched from the source. */
    currentFetchedAt: z.iso.datetime(),
    forecastFetchedAt: z.iso.datetime(),
    /** True when either part is past its freshness time (served from cache). */
    stale: z.boolean()
  })
})
export type ForecastResponse = z.infer<typeof forecastResponseSchema>
