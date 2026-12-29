import { z } from 'zod'
import type { SavedPlace } from './account-data.js'
import { type DashboardTile, TILE_KINDS, TILE_SIZES, tileKey } from './dashboard.js'
import { apiErrorSchema } from './errors.js'
import {
  EMAIL_PATTERN,
  MAX_EMAIL_LENGTH,
  MAX_LISTED_SESSIONS,
  MAX_NAME_LENGTH,
  MAX_SAVED_PLACES,
  MAX_TILES,
  PASSWORD_LENGTH
} from './limits.js'
import { MAX_PLACE_ID, languageSchema } from './places.js'
import { pushSettingsSchema } from './push-settings.js'
import { SIGN_IN_PROVIDERS } from './sign-in.js'
import { warningLevelSchema } from './warnings.js'

/** Half of a surrogate pair is no character: a database cannot keep it. */
const wellFormed = [
  (text: string) => text.isWellFormed(),
  { message: 'Must be valid Unicode' }
] as const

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
  github: z.boolean(),
  /** Whether our mail gets through: used up for today, or the last one failed. */
  mail: z.enum(['ok', 'limited', 'failing'])
})
export type AccountOptions = z.infer<typeof accountOptionsSchema>

/** The path of the routes about one provider. */
export const signInProviderParamsSchema = z.object({ provider: z.enum(SIGN_IN_PROVIDERS) })
export type SignInProviderParams = z.infer<typeof signInProviderParamsSchema>

/** The body that starts a sign-in: the language of the page to come back to. */
export const signInStartSchema = z.object({ lang: languageSchema })
export type SignInStart = z.infer<typeof signInStartSchema>

/** In lower case from here on: people type their address either way. */
const email = z.email({ pattern: EMAIL_PATTERN }).max(MAX_EMAIL_LENGTH).toLowerCase()
const newPassword = z.string().min(PASSWORD_LENGTH.min).max(PASSWORD_LENGTH.max)
const password = z.string().min(1).max(PASSWORD_LENGTH.max)
/** From a link in a mail. */
const token = z.string().min(1).max(1000)

/**
 * A trap: people do not see this field, and programs that fill in every form
 * they meet give themselves away. Any text is fine here: the answer must not
 * tell that it was noticed.
 */
const website = z.string().optional().meta({ description: 'Leave it out, or empty' })

/** The body of POST /api/auth/password/sign-up. */
export const signUpSchema = signInStartSchema.extend({
  name: z
    .string()
    .trim()
    .min(1)
    .max(MAX_NAME_LENGTH)
    .refine(...wellFormed),
  email,
  password: newPassword,
  website
})
export type SignUp = z.infer<typeof signUpSchema>

/** The body of POST /api/auth/password/sign-in. */
export const passwordSignInSchema = z.object({ email, password })
export type PasswordSignIn = z.infer<typeof passwordSignInSchema>

/** The body of POST /api/auth/password/confirm: the password shows who signed up. */
export const emailConfirmationSchema = z.object({ token, password })
export type EmailConfirmation = z.infer<typeof emailConfirmationSchema>

/** The body of POST /api/auth/password/forgot. */
export const passwordForgottenSchema = signInStartSchema.extend({ email, website })
export type PasswordForgotten = z.infer<typeof passwordForgottenSchema>

/**
 * The body of POST /api/auth/password/reset. The language of the mail to the
 * owner has a default: a page opened before release 2.4.1 does not send one.
 */
export const passwordResetSchema = z.object({
  lang: languageSchema.default('pl'),
  token,
  password: newPassword
})
export type PasswordReset = z.infer<typeof passwordResetSchema>

/** An account's id, as its own answers and requests carry it. */
const accountId = z.string().min(1).max(36)

/**
 * Whose account the page shows, in every request that changes the account
 * itself: the cookie may be someone else's by now, after a sign-in in another tab.
 */
export const accountRefSchema = z.object({ accountId })
export type AccountRef = z.infer<typeof accountRefSchema>

/** The body of POST /api/account/sign-in-methods/:provider. */
export const linkStartSchema = signInStartSchema.extend({ accountId })
export type LinkStart = z.infer<typeof linkStartSchema>

/** The page of Google or GitHub to open next. */
export const signInRedirectSchema = z.object({ url: z.url() })
export type SignInRedirect = z.infer<typeof signInRedirectSchema>

const signInMethod = {
  method: z.enum(['password', ...SIGN_IN_PROVIDERS]),
  addedAt: z.iso.datetime()
}

/** The body of GET /api/account/sign-in-methods. */
export const signInMethodsSchema = z.object({ methods: z.array(z.object(signInMethod)) })
export type SignInMethods = z.infer<typeof signInMethodsSchema>

const session = {
  /** Browser and system, like "Chrome, Windows"; null when not known. */
  device: z.string().min(1).nullable(),
  signedInAt: z.iso.datetime()
}
const sessionId = z.string().min(1).max(36)

/** The body of GET /api/account/sessions: where the account is signed in, this device first. */
export const accountSessionsSchema = z.object({
  sessions: z
    .array(
      z.object({
        id: sessionId,
        ...session,
        /** Noted once a day at most, so it can be a day behind. */
        lastUsedAt: z.iso.datetime(),
        /** Whether it is the session of this request. */
        current: z.boolean(),
        /** Signed out by a long absence, and kept only for its notifications. */
        expired: z.boolean()
      })
    )
    .max(MAX_LISTED_SESSIONS)
})
export type AccountSessions = z.infer<typeof accountSessionsSchema>

/** The body of POST /api/account/sessions/end. */
export const sessionRefSchema = accountRefSchema.extend({ sessionId })
export type SessionRef = z.infer<typeof sessionRefSchema>

const placeText = z
  .string()
  .max(200)
  .refine(...wellFormed)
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

export const dashboardTileSchema = z.object({
  // The planner is still to come: the pages offer it a release after the API
  // takes it, and TILE_KINDS names it then.
  kind: z.enum([...TILE_KINDS, 'planner'] as unknown as typeof TILE_KINDS),
  size: z.enum(TILE_SIZES),
  place: savedPlaceSchema
}) satisfies z.ZodType<DashboardTile>

/**
 * The tiles in their order; null for a person who has not made a dashboard.
 * A tile with nothing to show for its place (see `canShow`) is not refused:
 * the list of cities may change, and the tile itself says so.
 */
const dashboardSchema = z
  .array(dashboardTileSchema)
  .max(MAX_TILES)
  .refine((tiles) => new Set(tiles.map(tileKey)).size === tiles.length, {
    message: 'Each kind once for a place'
  })
  .nullable()

/** Saves an account remembers by their ids, the latest first. */
export const REMEMBERED_SAVES = 20

const accountContent = {
  /** Whose data this is; a save for anyone but the person signed in is refused. */
  accountId,
  places: savedPlacesSchema,
  settings: accountSettingsSchema.nullable()
}

/**
 * GET /api/account/data: what an account keeps for its devices. Saved rows
 * are checked against it when read, so a new field must be optional or come
 * with a migration.
 */
export const accountDataSchema = z.object({
  ...accountContent,
  dashboard: dashboardSchema,
  /** 0 until the first save, then one more with each. */
  version: z.number().int().min(0),
  /**
   * The ids of the last saves. A device whose answer got lost finds its own
   * here when the save went through after all, whoever saved since.
   */
  saves: z.array(z.string()).max(REMEMBERED_SAVES)
})
export type AccountData = z.infer<typeof accountDataSchema>

/** The body of PUT /api/account/data. */
export const accountSaveSchema = z.object({
  ...accountContent,
  /** Without it the saved one stays: a page opened before release 2.5.0 does not know of it. */
  dashboard: dashboardSchema.optional(),
  /** The version this save changes; over any other one it is refused. */
  version: z.number().int().min(0),
  /** Made up by the device, a new one for each save. */
  saveId: z.uuid()
})
export type AccountSave = z.infer<typeof accountSaveSchema>

/** The 200 of PUT /api/account/data. */
export const accountSavedSchema = z.object({ version: z.number().int().min(1) })
export type AccountSaved = z.infer<typeof accountSavedSchema>

/** The 409 of PUT /api/account/data when another device was first: join with `current`, send again. */
export const accountDataConflictSchema = apiErrorSchema.extend({
  error: z.literal('version_conflict'),
  current: accountDataSchema
})
export type AccountDataConflict = z.infer<typeof accountDataConflictSchema>

/** The file of GET /api/account/export. */
export const accountExportSchema = z.object({
  exportedAt: z.iso.datetime(),
  account: accountSchema,
  /** The photo itself, as a `data:` address. */
  photo: z.string().nullable(),
  signInMethods: z.array(
    z.object({
      ...signInMethod,
      /** The person's id at Google or GitHub; null for a password. */
      providerAccountId: z.string().nullable()
    })
  ),
  sessions: z.array(z.object({ ...session, expiresAt: z.iso.datetime() })),
  /** The devices that get notifications, without the address and the keys of the browser. */
  notifications: z.array(
    z.object({
      device: session.device,
      /** Whose service delivers them, like `fcm.googleapis.com`. */
      service: z.string(),
      lang: languageSchema,
      turnedOnAt: z.iso.datetime(),
      /** The warnings it has been told of that have not ended yet. */
      told: z.array(
        z.object({
          event: z.string(),
          level: warningLevelSchema,
          from: z.string(),
          to: z.string(),
          at: z.iso.datetime()
        })
      ),
      /** The last day whose weather it has been told of, or that had nothing to tell. */
      weatherFor: z.iso.date().nullable()
    })
  ),
  /** What they are about; null until someone turns them on or chooses. */
  notificationSettings: pushSettingsSchema.nullable(),
  places: savedPlacesSchema,
  settings: accountSettingsSchema.nullable(),
  dashboard: dashboardSchema
})
export type AccountExport = z.infer<typeof accountExportSchema>
