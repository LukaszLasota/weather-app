import { loadConfig } from '../config/config.js'

/** dist/migrate.js gives up after this long, so a stalled database cannot hang a deploy. */
export const MIGRATE_TIMEOUT_MS = 60_000

export interface MigrateResult {
  exitCode: 0 | 1
  /** The only line migrate.js prints. */
  line: string
}

/**
 * Runs the migrations against DATABASE_URL and returns what to print. A
 * failure prints only an error code: mysql2 messages name the database user
 * and host, and the deploy log is public in GitHub Actions.
 */
export async function migrateCommand(
  env: Record<string, string | undefined>,
  migrate: (databaseUrl: string) => Promise<void>,
  timeoutMs = MIGRATE_TIMEOUT_MS
): Promise<MigrateResult> {
  let databaseUrl: string
  try {
    databaseUrl = loadConfig(env).databaseUrl
  } catch (err) {
    // loadConfig names the variable and never echoes its value.
    return { exitCode: 1, line: `migrate: failed (config: ${(err as Error).message})` }
  }
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(), { code: 'timeout' })), timeoutMs)
  })
  try {
    await Promise.race([migrate(databaseUrl), timeout])
    return { exitCode: 0, line: 'migrate: done' }
  } catch (err) {
    return { exitCode: 1, line: `migrate: failed (${failureCode(err)})` }
  } finally {
    clearTimeout(timer)
  }
}

/**
 * The error code of a failed migration. drizzle 0.45 wraps the mysql2 error in
 * a DrizzleQueryError, so the code sits on `cause`.
 */
export function failureCode(err: unknown): string {
  return codeOf(causeOf(err)) ?? codeOf(err) ?? 'unknown'
}

function causeOf(err: unknown): unknown {
  return typeof err === 'object' && err !== null && 'cause' in err ? err.cause : undefined
}

function codeOf(err: unknown): string | undefined {
  if (typeof err !== 'object' || err === null || !('code' in err)) return undefined
  // Codes are identifiers (ER_ACCESS_DENIED_ERROR, ECONNREFUSED); anything
  // else is not printed.
  return typeof err.code === 'string' && /^[A-Za-z0-9_]{1,64}$/.test(err.code)
    ? err.code
    : undefined
}
