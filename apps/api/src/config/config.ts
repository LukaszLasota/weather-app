import { createRequire } from 'node:module'
import { type AuthSetup, loadAuthSetup } from '../auth/auth-config.js'
import { type PushSetup, loadPushSetup } from '../push/push-config.js'

export interface AppConfig {
  databaseUrl: string
  /** The port on the loopback interface; not used when `socket` is set. */
  port: number
  /** The unix socket to listen on instead of the port, as on the server. */
  socket?: string | undefined
  /** The API package version, reported by GET /api/health. */
  version: string
  /** Accounts are optional: their settings never stop the API (see AuthSetup). */
  auth: AuthSetup
  /** Notifications are optional in the same way. */
  push: PushSetup
}

/** Injection token for the AppConfig that main.ts builds at startup. */
export const APP_CONFIG = Symbol('APP_CONFIG')

// package.json sits two levels up from both src/config and dist/config.
const { version } = createRequire(import.meta.url)('../../package.json') as { version: string }

/**
 * Reads the API settings from environment variables. Throws an error that
 * names the variable when one is missing or invalid; values are never echoed
 * (DATABASE_URL holds a password).
 */
export function loadConfig(env: Record<string, string | undefined>): AppConfig {
  const databaseUrl = env.DATABASE_URL
  if (!databaseUrl) throw new Error('DATABASE_URL is not set')
  assertMysqlUrl(databaseUrl)
  const auth = loadAuthSetup(env)
  return {
    databaseUrl,
    port: parsePort(env.PORT),
    socket: parseSocket(env.API_SOCKET),
    version,
    auth,
    push: loadPushSetup(env, auth)
  }
}

/**
 * The checks mysql2 makes later, done here so that its error (which quotes the
 * whole URL, password included) never reaches the log.
 */
function assertMysqlUrl(value: string): void {
  const invalid = new Error(
    'DATABASE_URL must be mysql://user:password@host/database, with special characters in the password percent-encoded'
  )
  let url: URL
  try {
    url = new URL(value)
    for (const part of [url.username, url.password, url.hostname, url.pathname])
      decodeURIComponent(part)
  } catch {
    throw invalid
  }
  const complete =
    url.protocol === 'mysql:' && url.username && url.hostname && url.pathname.length > 1
  if (!complete || url.hash) throw invalid
  // mysql2 turns every query parameter into a connection option. Only the
  // socket is needed (a database user allowed from localhost only); a typo
  // would silently fall back to TCP and fail as a wrong password.
  for (const [key, option] of url.searchParams) {
    if (key !== 'socketPath' || !option.startsWith('/'))
      throw new Error('DATABASE_URL may only carry ?socketPath=/absolute/path')
  }
}

function parsePort(value: string | undefined): number {
  if (value === undefined) return 3001
  const port = /^\d+$/.test(value) ? Number(value) : Number.NaN
  if (!(port >= 1 && port <= 65535)) throw new Error('PORT must be a whole number from 1 to 65535')
  return port
}

function parseSocket(value: string | undefined): string | undefined {
  if (!value) return undefined
  if (!value.startsWith('/')) throw new Error('API_SOCKET must be an absolute path')
  return value
}
