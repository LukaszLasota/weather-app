import { errorCode } from './error-code.js'

/**
 * A database error behind the cache or the upstream budget. Nothing of the
 * original error is kept but its code: drizzle's error message holds the SQL
 * with its parameters (a cache key is a typed city), and mysql2's names the
 * database user and host. Nest logs an unhandled error with its whole `cause`
 * chain, so the cause is a fresh Error carrying the code only.
 */
export class StorageUnavailableError extends Error {
  /** The database or network error code, `timeout`, or `unknown`. */
  readonly code: string

  constructor(error: unknown) {
    const code = errorCode(error) ?? 'unknown'
    super('Storage unavailable', { cause: new Error(code) })
    this.name = 'StorageUnavailableError'
    this.code = code
  }
}
