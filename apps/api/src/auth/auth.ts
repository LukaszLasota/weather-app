import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { betterAuth } from 'better-auth/minimal'
import { PASSWORD_LENGTH } from '@weatherhub/shared'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { authAccounts, authVerifications, sessions, users } from '../db/schema.js'
import { currentRequest } from '../http/request-context.js'
import type { AuthConfig } from './auth-config.js'
import { logAuth } from './auth-log.js'
import { passwordHashing } from './password-hashing.js'
import { noteInPasswordFlow } from './password-flow.js'
import { noteInFlow, refuseWhenOver } from './sign-in-flow.js'
import { unknownPage } from './sign-in-pages.js'
import { socialProviders } from './social-providers.js'

/** Where Google and GitHub send people back to, below the API's prefix. */
export const AUTH_PATH = '/api/auth'
/**
 * `__Host-` makes browsers refuse the cookie from any other host. Our parent
 * domain is shared and not on the Public Suffix List, so without it a
 * neighbouring site could plant its own session in a visitor's browser.
 * ownCookies closes the way around it.
 */
export const COOKIE_PREFIX = '__Host-weatherhub'

const DAY = 24 * 60 * 60
export const SESSION_DAYS = 30
/** How long after signing in a person may delete the account or change how they sign in. */
export const FRESH_SESSION_SECONDS = 10 * 60

/** How long the links in mails work. */
export const CONFIRMATION_SECONDS = DAY
const RESET_SECONDS = 60 * 60

/** Fields Better Auth would store and we have no columns for. */
const NO_CLIENT = { ipAddress: undefined, userAgent: undefined }
/** What we keep of the browser instead. Outside a request, and for one we cannot name, nothing changes. */
const client = () => ({ ...NO_CLIENT, device: currentRequest()?.device ?? undefined })
const NO_TOKENS = {
  accessToken: undefined,
  refreshToken: undefined,
  idToken: undefined,
  accessTokenExpiresAt: undefined,
  refreshTokenExpiresAt: undefined,
  scope: undefined
}
type Fields = Record<string, string | undefined>
const write = (fields: () => Fields) => () => Promise.resolve({ data: fields() })
/** Before a new row; an `async` function, so that refusing is a rejection. */
const writeNew = (fields: () => Fields) => async () => {
  refuseWhenOver()
  return write(fields)()
}
const noteWhose = ({ userId }: { userId: string }) => Promise.resolve(noteInFlow({ userId }))

/**
 * We call its functions (`auth.api`) from our own controllers and never mount
 * its router. The router is where Better Auth checks the origin of a request
 * and the addresses to return to, so SameOriginGuard does the first, and a
 * return address must never come from the client.
 */
export function createAuth(config: AuthConfig, db: MySql2Database) {
  const auth = betterAuth({
    appName: 'WeatherHub',
    baseURL: config.origin,
    basePath: AUTH_PATH,
    secret: config.secret,
    database: drizzleAdapter(db, {
      provider: 'mysql',
      schema: {
        user: users,
        session: sessions,
        account: authAccounts,
        verification: authVerifications
      },
      transaction: true
    }),
    emailAndPassword: {
      enabled: config.mail !== null,
      // PasswordService opens accounts itself: a new sign-up must replace one that waits.
      disableSignUp: true,
      requireEmailVerification: true,
      minPasswordLength: PASSWORD_LENGTH.min,
      maxPasswordLength: PASSWORD_LENGTH.max,
      password: passwordHashing(),
      resetPasswordTokenExpiresIn: RESET_SECONDS,
      revokeSessionsOnPasswordReset: true,
      sendResetPassword: ({ token }) => noteInPasswordFlow({ token }),
      onPasswordReset: ({ user }) => noteInPasswordFlow({ user })
    },
    // The token of a reset link is worth a password: the table keeps a hash of it.
    verification: { storeIdentifier: 'hashed' },
    socialProviders: socialProviders(config, db),
    onAPIError: { errorURL: unknownPage(config.origin) },
    session: {
      expiresIn: SESSION_DAYS * DAY,
      updateAge: DAY,
      freshAge: FRESH_SESSION_SECONDS,
      additionalFields: { device: { type: 'string', required: false, input: false } }
    },
    account: {
      // The same address at Google and in an account here proves nothing about
      // who opened the account: people link the two themselves, signed in.
      accountLinking: { enabled: true, disableImplicitLinking: true },
      // The OAuth state in an encrypted cookie: starting a sign-in writes no row.
      storeStateStrategy: 'cookie'
    },
    databaseHooks: {
      session: {
        create: { before: writeNew(client), after: noteWhose },
        update: { before: write(client) }
      },
      account: {
        create: { before: writeNew(() => NO_TOKENS), after: noteWhose },
        update: { before: write(() => NO_TOKENS) }
      }
    },
    advanced: {
      cookiePrefix: COOKIE_PREFIX,
      // True would put `__Secure-` in front of our prefix and undo it.
      useSecureCookies: false,
      defaultCookieAttributes: { secure: true, httpOnly: true, sameSite: 'lax', path: '/' },
      // It would insist on the columns left out on purpose; auth.int-spec.ts
      // compares the schema instead and allows exactly those to be missing.
      database: { validateSchema: false }
    },
    // Our own limits count instead (IpThrottlerGuard); these depend on NODE_ENV.
    rateLimit: { enabled: false },
    telemetry: { enabled: false },
    logger: { level: 'warn', log: logAuth }
  })
  // It starts in the background. Without this a failed start would end the
  // process; every call to `auth` still rejects, and the routes answer 503.
  auth.$context.catch((error: unknown) => logAuth('error', 'Accounts failed to start', error))
  return auth
}

export type Auth = ReturnType<typeof createAuth>
