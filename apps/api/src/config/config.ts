import { createRequire } from 'node:module'

export interface AppConfig {
  databaseUrl: string
  port: number
  /** The API package version, reported by GET /api/health. */
  version: string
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
  return { databaseUrl, port: parsePort(env.PORT), version }
}

function parsePort(value: string | undefined): number {
  if (value === undefined) return 3001
  const port = /^\d+$/.test(value) ? Number(value) : Number.NaN
  if (!(port >= 1 && port <= 65535)) throw new Error('PORT must be a whole number from 1 to 65535')
  return port
}
