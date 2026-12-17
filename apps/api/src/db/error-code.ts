/**
 * The error code of a database or network error (ER_ACCESS_DENIED_ERROR,
 * ECONNREFUSED), looked up along the `cause` chain: drizzle wraps the mysql2
 * error in a DrizzleQueryError, whose message holds the SQL and its
 * parameters. Only identifier-like codes count, so the result is safe to log.
 */
export function errorCode(error: unknown): string | undefined {
  let current = error
  for (let depth = 0; depth < 5 && typeof current === 'object' && current !== null; depth++) {
    const code = (current as { code?: unknown }).code
    if (typeof code === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(code)) return code
    current = (current as { cause?: unknown }).cause
  }
  return undefined
}
