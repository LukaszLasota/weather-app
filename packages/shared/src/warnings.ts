import { z } from 'zod'
import { countyCodeSchema, voivodeshipCodeSchema } from './counties.js'

/** 1 (yellow), 2 (orange) or 3 (red), as IMGW grades its warnings. */
export const warningLevelSchema = z.union([z.literal(1), z.literal(2), z.literal(3)])
export type WarningLevel = z.infer<typeof warningLevelSchema>

const warning = {
  id: z.string(),
  /** What is coming, in Polish, as IMGW names it: "Silny wiatr". */
  event: z.string(),
  /** In percent; null when IMGW gives none. */
  probability: z.number().int().min(0).max(100).nullable(),
  from: z.iso.datetime(),
  publishedAt: z.iso.datetime(),
  /** IMGW's description, in Polish only. */
  text: z.string(),
  comment: z.string().nullable()
}

/** A weather warning, issued for counties. */
export const meteoWarningSchema = z.object({
  ...warning,
  level: warningLevelSchema,
  to: z.iso.datetime(),
  /** TERYT codes of the counties it is for. */
  counties: z.array(countyCodeSchema).min(1)
})
export type MeteoWarning = z.infer<typeof meteoWarningSchema>

/** A warning about rivers, issued for catchments. */
export const hydroWarningSchema = z.object({
  ...warning,
  /** Null for a drought, which has no level. */
  level: warningLevelSchema.nullable(),
  /** Null until further notice. */
  to: z.iso.datetime().nullable(),
  areas: z
    .array(
      z.object({
        /** Null when IMGW names none we know. */
        voivodeship: voivodeshipCodeSchema.nullable(),
        /** The catchment, in Polish. */
        description: z.string()
      })
    )
    .min(1)
})
export type HydroWarning = z.infer<typeof hydroWarningSchema>

function part<T extends z.ZodType>(warnings: T) {
  return z
    .object({
      /** ISO 8601 (UTC) time the list was fetched from IMGW. */
      fetchedAt: z.iso.datetime(),
      /** True when the list is past its time and IMGW does not answer: it may have newer ones. */
      stale: z.boolean(),
      /** False when some of what IMGW sent could not be read: a warning may be missing here. */
      complete: z.boolean(),
      warnings: z.array(warnings)
    })
    .nullable()
}

/**
 * The warnings in force and announced, those past their end left out. A part
 * is null when its list could not be fetched: that is not "no warnings".
 */
export const warningsResponseSchema = z.object({
  meteo: part(meteoWarningSchema),
  hydro: part(hydroWarningSchema)
})
export type WarningsResponse = z.infer<typeof warningsResponseSchema>
