import { z } from 'zod'
import { latitudeParam, longitudeParam } from './query.js'

/** GET /api/climate query. */
export const climateQuerySchema = z.object({
  lat: latitudeParam.meta({ description: 'Latitude, -90 to 90', example: '50.06' }),
  lon: longitudeParam.meta({ description: 'Longitude, -180 to 180', example: '19.94' })
})
export type ClimateQuery = z.infer<typeof climateQuerySchema>

/** The reference period of the normals (WMO). */
export const CLIMATE_PERIOD = { from: 1991, to: 2020 } as const

/** Days around a calendar day whose values make its sample (±7: 15 days a year). */
export const CLIMATE_WINDOW_DAYS = 7

/** Days before today and after it that GET /api/climate answers for. */
export const CLIMATE_PAST_DAYS = 30
export const CLIMATE_FUTURE_DAYS = 7

const value = z.number()
const year = z.number().int()

/** A temperature's spread on a calendar day in 1991–2020 (°C). */
const temperatureNormalSchema = z.object({
  mean: value,
  p10: value,
  p90: value,
  /** The highest value on this very calendar day (for the minimum: the lowest), and its year. */
  record: value,
  recordYear: year
})

/**
 * The normal of one calendar day: the 15-day window around it in each year
 * of 1991–2020 for the means and percentiles; records from the day itself.
 * Units: °C and mm (snowfall in cm, as the source gives it).
 */
export const climateNormalSchema = z.object({
  temperatureMax: temperatureNormalSchema,
  /** `record` is the lowest minimum. */
  temperatureMin: temperatureNormalSchema,
  temperatureMean: temperatureNormalSchema.pick({ mean: true, p10: true, p90: true }),
  precipitation: z.object({
    mean: value,
    p90: value,
    /** Share of days with at least 1 mm, 0 to 1. */
    wetShare: value,
    record: value,
    recordYear: year
  }),
  snowfall: z.object({ mean: value, record: value, recordYear: year })
})
export type ClimateNormal = z.infer<typeof climateNormalSchema>

/** The values of one day, measured (analysis) or forecast. Units as in ClimateNormal. */
export const climateActualSchema = z.object({
  temperatureMax: value.nullable(),
  temperatureMin: value.nullable(),
  temperatureMean: value.nullable(),
  precipitation: value.nullable(),
  snowfall: value.nullable()
})
export type ClimateActual = z.infer<typeof climateActualSchema>

export const climateDaySchema = z.object({
  /** Local date at the place, e.g. 2026-12-20. */
  date: z.string(),
  /**
   * True when the values are a forecast: the day the data was fetched on and
   * later. Normally today and later; with stale data (`meta.stale`) also a
   * few past days, and the newest days may have no values.
   */
  forecast: z.boolean(),
  actual: climateActualSchema,
  /** The normal of this calendar day; null until the normals are ready. */
  normal: climateNormalSchema.nullable()
})
export type ClimateDay = z.infer<typeof climateDaySchema>

/** Where the normals stand for the place's grid cell. */
export const climateNormalsStateSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ready'),
    /**
     * `era5`: ERA5 reanalysis (Open-Meteo), cells of 0.25°. `power`: NASA
     * POWER (MERRA-2), cells of ½° × ⅝°, a coarser stand-in while the ERA5
     * cell is not ready; its snowfall is estimated from the water equivalent.
     */
    source: z.enum(['era5', 'power']),
    period: z.object({ from: year, to: year }),
    /** The grid cell's centre. */
    cell: z.object({ latitude: z.number(), longitude: z.number() }),
    /** True while the ERA5 normals are being prepared: ask again in a minute for them. */
    pending: z.boolean()
  }),
  /** Queued or being downloaded (a few minutes a cell); ask again in a minute. */
  z.object({ status: z.literal('preparing') }),
  /**
   * Cannot be prepared now (the budget share or this client's limit is used
   * up, the queue is full, or the download failed): ISO time to ask again.
   */
  z.object({ status: z.literal('unavailable'), retryAt: z.iso.datetime() })
])
export type ClimateNormalsState = z.infer<typeof climateNormalsStateSchema>

export const climateResponseSchema = z.object({
  location: z.object({
    latitude: z.number(),
    longitude: z.number(),
    timezone: z.string(),
    utcOffsetSeconds: z.number().int()
  }),
  normals: climateNormalsStateSchema,
  /** Today − 30 to today + 7 at the place: 38 days, oldest first. */
  days: z.array(climateDaySchema).length(CLIMATE_PAST_DAYS + 1 + CLIMATE_FUTURE_DAYS),
  meta: z.object({
    /** ISO 8601 (UTC) time the recent days were fetched. */
    recentFetchedAt: z.iso.datetime(),
    /** True when the recent days are past their freshness time (served from cache). */
    stale: z.boolean()
  })
})
export type ClimateResponse = z.infer<typeof climateResponseSchema>
