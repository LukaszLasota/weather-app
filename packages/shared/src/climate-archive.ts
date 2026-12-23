import { z } from 'zod'

/** The first year of the archive: ERA5 begins on 1 January 1940. */
export const ARCHIVE_FROM = 1940

/** A record and its day; the earliest day when several share the value. */
const extremeSchema = z.object({ value: z.number(), date: z.iso.date() })
export type ArchiveExtreme = z.infer<typeof extremeSchema>

/** One full calendar year of a grid cell in ERA5. Units: °C and mm. */
export const climateYearSchema = z.object({
  year: z.number().int(),
  /** The mean of the daily means, to 0.01: a trend is smaller than a tenth of a degree a year. */
  mean: z.number(),
  /** The highest daily maximum. */
  warmest: extremeSchema,
  /** The lowest daily minimum. */
  coldest: extremeSchema,
  /** The day with the most precipitation. */
  wettest: extremeSchema,
  /** The sum of the year. */
  precipitation: z.number()
})
export type ClimateYear = z.infer<typeof climateYearSchema>
