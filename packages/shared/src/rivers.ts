import { z } from 'zod'
import { voivodeshipCodeSchema } from './counties.js'
import { latitudeParam, longitudeParam } from './query.js'

/** GET /api/rivers/nearest query. */
export const nearestGaugeQuerySchema = z.object({ lat: latitudeParam, lon: longitudeParam })
export type NearestGaugeQuery = z.infer<typeof nearestGaugeQuerySchema>

const cm = z.number().int()

/** Against the gauge's own levels: under both, from the warning one, from the alarm one. */
export const gaugeStateSchema = z.enum(['normal', 'warning', 'alarm'])
export type GaugeState = z.infer<typeof gaugeStateSchema>

/** What a gauge last showed. Its zero is a mark of its own, so this is not the river's depth. */
export const gaugeReadingSchema = z.object({
  level: cm,
  measuredAt: z.iso.datetime(),
  state: gaugeStateSchema,
  /** How much the level changed in about a day (20 to 28 hours); null when not known. */
  change24h: cm.nullable()
})
export type GaugeReading = z.infer<typeof gaugeReadingSchema>

/** An IMGW river gauge that has both a warning and an alarm level. */
export const gaugeSchema = z.object({
  id: z.string(),
  /** Where it stands, in Polish: "Mielec 2". */
  name: z.string(),
  /** Null where IMGW names none, as by the sea in Gdańsk. */
  river: z.string().nullable(),
  latitude: z.number(),
  longitude: z.number(),
  /** By the borders; null for a gauge abroad. */
  voivodeship: voivodeshipCodeSchema.nullable(),
  warningLevel: cm,
  alarmLevel: cm,
  /** Null without a measurement from the last three hours. */
  reading: gaugeReadingSchema.nullable()
})
export type Gauge = z.infer<typeof gaugeSchema>

const freshness = {
  /** ISO 8601 (UTC) time the measurements were fetched from IMGW. */
  fetchedAt: z.iso.datetime(),
  /** True when they are past their time and IMGW does not answer. */
  stale: z.boolean()
}

export const riversResponseSchema = z.object({ ...freshness, gauges: z.array(gaugeSchema) })
export type RiversResponse = z.infer<typeof riversResponseSchema>

export const nearestGaugeResponseSchema = z.object({
  ...freshness,
  /** Null when there is none within 20 km. */
  gauge: gaugeSchema.extend({ distanceKm: z.number().nonnegative() }).nullable()
})
export type NearestGaugeResponse = z.infer<typeof nearestGaugeResponseSchema>
export type NearestGauge = NonNullable<NearestGaugeResponse['gauge']>
