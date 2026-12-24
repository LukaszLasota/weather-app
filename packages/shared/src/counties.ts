import { z } from 'zod'
import { MAX_COUNTY_POINTS } from './limits.js'
import { latitudeParam, longitudeParam } from './query.js'
import { VOIVODESHIPS, type VoivodeshipCode } from './voivodeships.js'

export const voivodeshipCodeSchema = z.enum(
  Object.keys(VOIVODESHIPS) as [VoivodeshipCode, ...VoivodeshipCode[]]
)

/** "50.06,50.29" as numbers, each read by `one`. */
function listOf<T extends z.ZodType<number, string>>(one: T) {
  return (
    z
      .string()
      // latitudeParam's length and a comma for each.
      .max(MAX_COUNTY_POINTS * 33)
      .transform((list) => list.split(','))
      .pipe(z.array(one).min(1).max(MAX_COUNTY_POINTS))
  )
}

/**
 * GET /api/counties query: `lat=50.06,50.29&lon=19.94,21.42`. No semicolons:
 * some proxies cut a query at them.
 */
export const countiesQuerySchema = z
  .object({
    lat: listOf(latitudeParam).meta({
      description: `Latitudes of up to ${MAX_COUNTY_POINTS} points, separated by commas`,
      example: '50.06,50.29'
    }),
    lon: listOf(longitudeParam).meta({
      description: 'Their longitudes, in the same order',
      example: '19.94,21.42'
    })
  })
  .refine(({ lat, lon }) => lat.length === lon.length, {
    message: 'Expected as many longitudes as latitudes',
    path: ['lon']
  })
export type CountiesQuery = z.infer<typeof countiesQuerySchema>

export const countyCodeSchema = z.string().regex(/^\d{4}$/)

export const countySchema = z.object({
  /** TERYT code of the county (powiat). */
  code: countyCodeSchema,
  /** The Polish name without "powiat": "mielecki"; a city with county rights: "Kraków". */
  name: z.string(),
  voivodeship: voivodeshipCodeSchema
})
export type County = z.infer<typeof countySchema>

export const countiesResponseSchema = z.object({
  /** One for each point asked for, in the same order; null outside Poland. */
  counties: z.array(countySchema.nullable())
})
export type CountiesResponse = z.infer<typeof countiesResponseSchema>
