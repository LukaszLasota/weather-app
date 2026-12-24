import { z } from 'zod'
import type { SavedPlace } from './account-data.js'
import { apiErrorSchema } from './errors.js'
import { MAX_SAVED_PLACES } from './limits.js'
import { MAX_PLACE_ID } from './places.js'

/** The body of GET /api/account: the person who is signed in. */
export const accountSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  email: z.string(),
  /** An address on our own server, or null: the front shows initials then. */
  image: z.string().nullable(),
  createdAt: z.iso.datetime()
})
export type Account = z.infer<typeof accountSchema>

/** The body of GET /api/account/options: the ways to sign in that work now. */
export const accountOptionsSchema = z.object({
  password: z.boolean(),
  google: z.boolean(),
  github: z.boolean()
})
export type AccountOptions = z.infer<typeof accountOptionsSchema>

/** Half of a surrogate pair is no character: a database cannot keep it. */
const placeText = z
  .string()
  .max(200)
  .refine((text) => text.isWellFormed(), { message: 'Must be valid Unicode' })
const placeName = placeText.min(1).optional()

/** A place on the "my places" list. */
export const savedPlaceSchema = z.object({
  id: z.number().int().min(1).max(MAX_PLACE_ID),
  names: z
    .object({ pl: placeName, en: placeName })
    .refine(({ pl, en }) => pl !== undefined || en !== undefined, {
      message: 'Expected a name in one language at least'
    }),
  admin1: placeText.nullable(),
  country: placeText.nullable(),
  latitude: z.number().min(-90).max(90),
  longitude: z.number().min(-180).max(180)
}) satisfies z.ZodType<SavedPlace>

export const accountSettingsSchema = z.object({
  temperatureUnit: z.enum(['c', 'f']),
  windUnit: z.enum(['kmh', 'ms', 'mph']),
  theme: z.enum(['light', 'dark', 'system'])
})
export type AccountSettings = z.infer<typeof accountSettingsSchema>

const savedPlacesSchema = z
  .array(savedPlaceSchema)
  .max(MAX_SAVED_PLACES)
  .refine((places) => new Set(places.map(({ id }) => id)).size === places.length, {
    message: 'Each place once'
  })

/**
 * What an account keeps for its devices: GET and PUT /api/account/data, both
 * ways. Saved rows are checked against it when read, so a new field must be
 * optional or come with a migration.
 */
export const accountDataSchema = z.object({
  /** Whose data this is; a PUT for anyone but the person signed in is refused. */
  accountId: z.string().min(1).max(36),
  /** 0 until the first save, then one more with each; a PUT names the version it changes. */
  version: z.number().int().min(0),
  places: savedPlacesSchema,
  settings: accountSettingsSchema.nullable()
})
export type AccountData = z.infer<typeof accountDataSchema>

/** The 409 of PUT /api/account/data when another device was first: join with `current`, send again. */
export const accountDataConflictSchema = apiErrorSchema.extend({
  error: z.literal('version_conflict'),
  current: accountDataSchema
})
export type AccountDataConflict = z.infer<typeof accountDataConflictSchema>

/** DELETE /api/account query: whose account the page shows, so a second tab cannot delete another. */
export const deleteAccountQuerySchema = accountDataSchema.pick({ accountId: true })
export type DeleteAccountQuery = z.infer<typeof deleteAccountQuerySchema>

/** The file of GET /api/account/export. */
export const accountExportSchema = z.object({
  exportedAt: z.iso.datetime(),
  account: accountSchema,
  signInMethods: z.array(
    z.object({
      method: z.enum(['password', 'google', 'github']),
      /** The person's id at Google or GitHub; null for a password. */
      providerAccountId: z.string().nullable(),
      addedAt: z.iso.datetime()
    })
  ),
  sessions: z.array(z.object({ signedInAt: z.iso.datetime(), expiresAt: z.iso.datetime() })),
  places: savedPlacesSchema,
  settings: accountSettingsSchema.nullable()
})
export type AccountExport = z.infer<typeof accountExportSchema>
