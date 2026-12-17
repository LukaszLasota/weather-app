import { z } from 'zod'

export const languageSchema = z.enum(['pl', 'en'])
export type Language = z.infer<typeof languageSchema>

/** Removes characters that never belong in a place name and print as nothing. */
export function stripInvisible(q: string): string {
  return q.replace(/[\u200B\u2060\uFEFF]/g, '')
}

/** Control characters other than tab, line feed and carriage return. */
const CONTROL = /(?![\t\n\r])\p{Cc}/u

/**
 * GET /api/places/search query: `q` is 2 to 100 characters after trimming,
 * without control characters, and with 2 letters or digits at least (each
 * query is a paid call to the source: invisible or format characters alone
 * must not make one).
 */
export const placeSearchQuerySchema = z.object({
  q: z
    .string()
    .trim()
    .min(2)
    .max(100)
    .refine((q) => !CONTROL.test(q), { message: 'Must not contain control characters' })
    .refine((q) => (q.match(/[\p{L}\p{N}]/gu)?.length ?? 0) >= 2, {
      message: 'Expected 2 letters or digits at least'
    }),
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
