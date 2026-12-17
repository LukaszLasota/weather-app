import { z } from 'zod'

export const languageSchema = z.enum(['pl', 'en'])
export type Language = z.infer<typeof languageSchema>

/** GET /api/places/search query: `q` is 2 to 100 characters after trimming. */
export const placeSearchQuerySchema = z.object({
  q: z.string().trim().min(2).max(100),
  lang: languageSchema.default('en')
})
export type PlaceSearchQuery = z.infer<typeof placeSearchQuerySchema>

/** One place from the geocoding source (GeoNames ids). */
export const placeSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  country: z.string().nullable(),
  countryCode: z.string().nullable(),
  /** Region, e.g. a voivodeship. */
  admin1: z.string().nullable(),
  /** Sub-region, e.g. a county. */
  admin2: z.string().nullable(),
  timezone: z.string().nullable(),
  population: z.number().int().nullable()
})
export type Place = z.infer<typeof placeSchema>

export const placeSearchResponseSchema = z.object({ results: z.array(placeSchema) })
export type PlaceSearchResponse = z.infer<typeof placeSearchResponseSchema>
