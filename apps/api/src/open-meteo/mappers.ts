import {
  FORECAST_DAYS,
  FORECAST_HOURS,
  type AirHour,
  type ForecastCurrent,
  type ForecastDay,
  type ForecastHour,
  type ForecastLocation,
  type Place
} from '@weatherhub/shared'
import { z } from 'zod'
import type { DailyValues } from '../climate/normals.js'

// Raw Open-Meteo responses, checked before mapping: a response that does not
// match is a bad response from the source, never a half-filled forecast.
const value = z.number().nullable()
const values = z.array(value)

const rawLocationSchema = z.object({
  elevation: value.optional(),
  timezone: z.string(),
  utc_offset_seconds: z.number().int()
})

const rawCurrentSchema = rawLocationSchema.extend({
  current: z.object({
    time: z.string(),
    temperature_2m: value,
    relative_humidity_2m: value,
    apparent_temperature: value,
    is_day: value,
    precipitation: value,
    weather_code: value,
    pressure_msl: value,
    wind_speed_10m: value,
    wind_direction_10m: value,
    wind_gusts_10m: value
  })
})

/**
 * One more than a forecast has. The source gives what falls and blows with
 * the time an hour ends at, so that of the last hour is one time later.
 */
export const SOURCE_HOURS = FORECAST_HOURS + 1

/** Every array of a time series is as long as its `time`, which has `length` entries. */
function series<T extends z.ZodRawShape>(shape: T, length: number) {
  return z
    .object({ time: z.array(z.string()).length(length), ...shape })
    .refine(
      (data) =>
        Object.values(data).every((column) => Array.isArray(column) && column.length === length),
      { message: `every column must have ${length} values` }
    )
}

const rawForecastSchema = rawLocationSchema.extend({
  hourly: series(
    {
      temperature_2m: values,
      precipitation_probability: values,
      precipitation: values,
      weather_code: values,
      wind_speed_10m: values,
      apparent_temperature: values,
      relative_humidity_2m: values,
      wind_gusts_10m: values
    },
    SOURCE_HOURS
  ),
  daily: series(
    {
      weather_code: values,
      temperature_2m_max: values,
      temperature_2m_min: values,
      precipitation_sum: values,
      precipitation_probability_max: values,
      sunrise: z.array(z.string().nullable()),
      sunset: z.array(z.string().nullable()),
      wind_speed_10m_max: values,
      wind_gusts_10m_max: values,
      uv_index_max: values
    },
    FORECAST_DAYS
  )
})

const rawPlaceSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  country: z.string().nullish(),
  country_code: z.string().nullish(),
  admin1: z.string().nullish(),
  admin2: z.string().nullish(),
  timezone: z.string().nullish(),
  population: z.number().nullish()
})

// The geocoding API leaves `results` out when nothing matches. Each result is
// checked on its own: one odd GeoNames entry must not fail the whole search.
const rawSearchSchema = z.object({ results: z.array(z.unknown()).optional() })

/** A WMO code is an integer; anything else from the source counts as missing. */
function code(raw: number | null): number | null {
  return raw !== null && Number.isInteger(raw) ? raw : null
}

/**
 * The location is the grid point asked for (`lat`, `lon`, already rounded by
 * the caller), not the model cell the source snapped it to, so the response
 * matches the cache key.
 */
function location(
  raw: z.infer<typeof rawLocationSchema>,
  lat: number,
  lon: number
): ForecastLocation {
  return {
    latitude: lat,
    longitude: lon,
    elevation: raw.elevation ?? null,
    timezone: raw.timezone,
    utcOffsetSeconds: raw.utc_offset_seconds
  }
}

/** Throws a ZodError when `raw` is not a current-conditions response. */
export function mapCurrent(
  raw: unknown,
  lat: number,
  lon: number
): { location: ForecastLocation; current: ForecastCurrent } {
  const data = rawCurrentSchema.parse(raw)
  const c = data.current
  return {
    location: location(data, lat, lon),
    current: {
      time: c.time,
      temperature: c.temperature_2m,
      apparentTemperature: c.apparent_temperature,
      humidity: c.relative_humidity_2m,
      precipitation: c.precipitation,
      weatherCode: code(c.weather_code),
      pressure: c.pressure_msl,
      windSpeed: c.wind_speed_10m,
      windDirection: c.wind_direction_10m,
      windGusts: c.wind_gusts_10m,
      isDay: c.is_day === null ? null : c.is_day === 1
    }
  }
}

const rawAirSchema = (hours: number) =>
  z.object({
    // Asked for in GMT, so the times are in UTC.
    utc_offset_seconds: z.literal(0),
    hourly: series(
      {
        european_aqi: values,
        pm10: values,
        pm2_5: values,
        nitrogen_dioxide: values,
        ozone: values
      },
      hours
    )
  })

/** Throws a ZodError when `raw` is not an air quality response of `hours` hours. */
export function mapAir(raw: unknown, hours: number): AirHour[] {
  const { hourly } = rawAirSchema(hours).parse(raw)
  // The model can go slightly under zero; far under, it is no amount.
  const amount = (column: (number | null)[], i: number) => {
    const value = column[i] ?? null
    return value === null || value < -1 ? null : Math.max(0, value)
  }
  return hourly.time.map((time, i) => ({
    time: new Date(`${time}Z`).toISOString(),
    europeanAqi: amount(hourly.european_aqi, i),
    pm25: amount(hourly.pm2_5, i),
    pm10: amount(hourly.pm10, i),
    no2: amount(hourly.nitrogen_dioxide, i),
    o3: amount(hourly.ozone, i)
  }))
}

/**
 * Throws a ZodError when `raw` is not a response of SOURCE_HOURS hours and 16
 * days. An hour here is the one that begins at its `time`: the temperature,
 * the humidity and the wind are those of its beginning, and the
 * precipitation, its probability, the weather code and the gusts, which the
 * source gives for the hour before each time, come from the next time.
 */
export function mapForecast(
  raw: unknown,
  lat: number,
  lon: number
): { location: ForecastLocation; hourly: ForecastHour[]; daily: ForecastDay[] } {
  const data = rawForecastSchema.parse(raw)
  const h = data.hourly
  const d = data.daily
  return {
    location: location(data, lat, lon),
    hourly: h.time.slice(0, FORECAST_HOURS).map((time, i) => ({
      time,
      temperature: h.temperature_2m[i] ?? null,
      precipitationProbability: h.precipitation_probability[i + 1] ?? null,
      precipitation: h.precipitation[i + 1] ?? null,
      weatherCode: code(h.weather_code[i + 1] ?? null),
      windSpeed: h.wind_speed_10m[i] ?? null,
      apparentTemperature: h.apparent_temperature[i] ?? null,
      humidity: h.relative_humidity_2m[i] ?? null,
      windGusts: h.wind_gusts_10m[i + 1] ?? null
    })),
    daily: d.time.map((date, i) => ({
      date,
      weatherCode: code(d.weather_code[i] ?? null),
      temperatureMax: d.temperature_2m_max[i] ?? null,
      temperatureMin: d.temperature_2m_min[i] ?? null,
      precipitationSum: d.precipitation_sum[i] ?? null,
      precipitationProbabilityMax: d.precipitation_probability_max[i] ?? null,
      sunrise: d.sunrise[i] ?? null,
      sunset: d.sunset[i] ?? null,
      windSpeedMax: d.wind_speed_10m_max[i] ?? null,
      windGustsMax: d.wind_gusts_10m_max[i] ?? null,
      uvIndexMax: d.uv_index_max[i] ?? null
    }))
  }
}

/**
 * Throws a ZodError when `raw` is not a geocoding response or no result fits;
 * skips single results that do not fit.
 */
export function mapPlaces(raw: unknown): Place[] {
  const results = rawSearchSchema.parse(raw).results ?? []
  const places = results.flatMap((result) => {
    const parsed = rawPlaceSchema.safeParse(result)
    return parsed.success ? [toPlace(parsed.data)] : []
  })
  // Every result rejected means the source changed its shape, not "no places":
  // an empty list would be cached as a valid answer.
  if (results.length > 0 && places.length === 0) rawPlaceSchema.parse(results[0])
  return places
}

/** Throws a ZodError when `raw` is not one place (the flat body of the lookup by id). */
export function mapPlace(raw: unknown): Place {
  return toPlace(rawPlaceSchema.parse(raw))
}

function toPlace(p: z.infer<typeof rawPlaceSchema>): Place {
  return {
    id: p.id,
    name: p.name,
    latitude: p.latitude,
    longitude: p.longitude,
    country: p.country ?? null,
    countryCode: p.country_code ?? null,
    admin1: p.admin1 ?? null,
    admin2: p.admin2 ?? null,
    timezone: p.timezone ?? null,
    // GeoNames counts people in whole numbers; anything else is noise.
    population: p.population != null && Number.isInteger(p.population) ? p.population : null
  }
}

/** The daily values a climate normal and the recent days are built from (archive and forecast). */
export const CLIMATE_DAILY_FIELDS =
  'temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum,snowfall_sum'
/** The same without snowfall, which a year's summary does not use: a fifth fewer calls. */
export const ARCHIVE_YEAR_FIELDS =
  'temperature_2m_max,temperature_2m_min,temperature_2m_mean,precipitation_sum'

const rawClimateDailySchema = rawLocationSchema.extend({
  daily: z
    .object({
      time: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).min(1),
      temperature_2m_max: values,
      temperature_2m_min: values,
      temperature_2m_mean: values,
      precipitation_sum: values,
      /** Only when asked for (ARCHIVE_YEAR_FIELDS is without it). */
      snowfall_sum: values.optional()
    })
    .refine((data) => Object.values(data).every((column) => column?.length === data.time.length), {
      message: 'every column must have as many values as `time`'
    })
})

/**
 * Daily CLIMATE_DAILY_FIELDS as DailyValues, with the location asked for
 * (`lat`, `lon`, see location()). Throws for another shape, for a column of
 * `fields` not there, or when the days are not `expectedDays` (when given).
 */
export function mapClimateDaily(
  raw: unknown,
  lat: number,
  lon: number,
  expectedDays?: number,
  fields = CLIMATE_DAILY_FIELDS
): { location: ForecastLocation; days: DailyValues[] } {
  const data = rawClimateDailySchema.parse(raw)
  const d = data.daily
  if (!d.snowfall_sum && fields.includes('snowfall_sum')) throw new Error('No snowfall_sum')
  if (expectedDays !== undefined && d.time.length !== expectedDays)
    throw new Error(`Expected ${expectedDays} days, got ${d.time.length}`)
  return {
    location: location(data, lat, lon),
    days: d.time.map((date, i) => ({
      date,
      temperatureMax: d.temperature_2m_max[i] ?? null,
      temperatureMin: d.temperature_2m_min[i] ?? null,
      temperatureMean: d.temperature_2m_mean[i] ?? null,
      precipitation: d.precipitation_sum[i] ?? null,
      snowfall: d.snowfall_sum?.[i] ?? null
    }))
  }
}
