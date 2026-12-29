import { z } from 'zod'
import { voivodeshipCodeSchema } from './counties.js'
import { FORECAST_HOURS } from './limits.js'
import { latitudeParam, longitudeParam } from './query.js'

/** GET /api/air query. */
export const airQuerySchema = z.object({ lat: latitudeParam, lon: longitudeParam })
export type AirQuery = z.infer<typeof airQuerySchema>

/** In µg/m³; null where the model has none. */
const concentration = z.number().nonnegative().nullable()

/** One hour of the CAMS model at a grid point. */
export const airHourSchema = z.object({
  /** ISO 8601 (UTC) start of the hour. */
  time: z.iso.datetime(),
  /** The European air quality index: 0 is the best; over 100 is extremely poor. */
  europeanAqi: z.number().nonnegative().nullable(),
  pm25: concentration,
  pm10: concentration,
  no2: concentration,
  o3: concentration
})
export type AirHour = z.infer<typeof airHourSchema>

/** The Polish air quality index, from 0 (very good) to 5 (very bad). */
export const airIndexSchema = z.number().int().min(0).max(5)

/** An air quality station of GIOŚ, the Polish environmental inspectorate. */
export const airStationSchema = z.object({
  id: z.number().int(),
  /** In Polish: "Mielec, ul. Biernackiego". */
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  voivodeship: voivodeshipCodeSchema.nullable(),
  /** Null when GIOŚ gives no index for it, or an old one. */
  reading: z
    .object({
      index: airIndexSchema,
      /** The hour of the measurements the index comes from. */
      measuredAt: z.iso.datetime()
    })
    .nullable()
})
export type AirStation = z.infer<typeof airStationSchema>

export const airResponseSchema = z.object({
  /** The model for this hour, anywhere in the world; null when it could not be fetched. */
  model: airHourSchema.nullable(),
  /** Its index hour by hour, from this one on: 48 of them, fewer from an old answer, none without the model. */
  hours: z.array(airHourSchema.pick({ time: true, europeanAqi: true })).max(FORECAST_HOURS),
  /** The nearest station with an index within 10 km; null without one, or when GIOŚ gave us none. */
  station: airStationSchema.extend({ distanceKm: z.number().nonnegative() }).nullable()
})
export type AirResponse = z.infer<typeof airResponseSchema>
export type NearestStation = NonNullable<AirResponse['station']>

export const airStationsResponseSchema = z.object({
  /** ISO 8601 (UTC) time the indexes were fetched from GIOŚ. */
  fetchedAt: z.iso.datetime(),
  /** True when they are past their time and GIOŚ does not answer. */
  stale: z.boolean(),
  stations: z.array(airStationSchema)
})
export type AirStationsResponse = z.infer<typeof airStationsResponseSchema>
