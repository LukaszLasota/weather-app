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

/** What the last years are compared with: WMO's reference period for the change of the climate. */
export const CHANGE_REFERENCE = { from: 1961, to: 1990 } as const
/** The last years compared with it. */
export const CHANGE_RECENT_YEARS = 10

const year = z.number().int()
const spanMeanSchema = z.object({ from: year, to: year, mean: z.number() })

/** How the yearly mean temperature changed over the archive. */
export const climateTrendSchema = z.object({
  /** The slope of the line through all the years, °C in ten years. */
  perDecade: z.number(),
  /** The mean of CHANGE_REFERENCE. */
  reference: spanMeanSchema,
  /** The mean of the last CHANGE_RECENT_YEARS years. */
  recent: spanMeanSchema
})
export type ClimateTrend = z.infer<typeof climateTrendSchema>

const yearMeanSchema = z.object({ year, mean: z.number() })
/** Records of the whole archive; the earliest when several share the value. */
export const archiveRecordsSchema = z.object({
  warmest: extremeSchema,
  coldest: extremeSchema,
  wettest: extremeSchema,
  warmestYear: yearMeanSchema,
  coldestYear: yearMeanSchema
})
export type ArchiveRecords = z.infer<typeof archiveRecordsSchema>

/** GET /api/climate/archive/:id: a city's archive, or how far its download is. */
export const climateArchiveSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('ready'),
    /** The centre of the ERA5 cell the city is in. */
    cell: z.object({ latitude: z.number(), longitude: z.number() }),
    period: z.object({ from: year, to: year }),
    /** Every year of the period, the oldest first. */
    years: z.array(climateYearSchema),
    trend: climateTrendSchema,
    records: archiveRecordsSchema
  }),
  z.object({
    status: z.literal('pending'),
    /** Years downloaded so far, `of` all. */
    years: z.number().int(),
    of: z.number().int()
  })
])
export type ClimateArchive = z.infer<typeof climateArchiveSchema>

/** GET /api/climate/archive: the cities that have an archive, or will. */
export const climateArchiveListSchema = z.object({
  cities: z.array(z.object({ id: z.number().int(), ready: z.boolean() }))
})
export type ClimateArchiveList = z.infer<typeof climateArchiveListSchema>
