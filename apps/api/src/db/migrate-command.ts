import { loadConfig } from '../config/config.js'
import { errorCode } from './error-code.js'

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
 * The error code of a failed migration, or `unknown`; never the message, which
 * names the database user and host.
 */
export function failureCode(err: unknown): string {
  return errorCode(err) ?? 'unknown'
}
