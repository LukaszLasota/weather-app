import { loadConfig } from '../config/config.js'
import { failureCode } from '../db/migrate-command.js'
import type { ImportResult } from './import.js'

/**
 * The GeoNames dumps, in the order their rows win: every populated place in
 * Poland, then the world's places with 500 people or more (CC BY 4.0).
 */
export const GEONAMES_SOURCES = [
  { url: 'https://download.geonames.org/export/dump/PL.zip', file: 'PL.txt' },
  { url: 'https://download.geonames.org/export/dump/cities500.zip', file: 'cities500.txt' }
] as const

/** dist/geonames-import.js gives up after this long, downloads included. */
export const IMPORT_TIMEOUT_MS = 10 * 60_000
/** Each download gets this long. */
export const DOWNLOAD_TIMEOUT_MS = 3 * 60_000
/** A dump far bigger than today's (cities500.zip is about 14 MB) is not one. */
export const MAX_DOWNLOAD_BYTES = 64 * 1024 * 1024

export interface CommandResult {
  exitCode: 0 | 1
  /** The only line geonames-import.js prints. */
  line: string
}

/** The flags of geonames-import.js: `--if-empty` only. */
export function parseArgs(argv: readonly string[]): { ifEmpty: boolean } | null {
  const unknown = argv.filter((arg) => arg !== '--if-empty')
  return unknown.length > 0 ? null : { ifEmpty: argv.includes('--if-empty') }
}

/**
 * Runs the import against DATABASE_URL and returns what to print. Like the
 * migrations, a failure prints only an error code: mysql2 messages name the
 * database user and host, and the deploy log is public in GitHub Actions.
 */
export async function importCommand(
  env: Record<string, string | undefined>,
  argv: readonly string[],
  run: (databaseUrl: string, ifEmpty: boolean) => Promise<ImportResult>,
  timeoutMs = IMPORT_TIMEOUT_MS
): Promise<CommandResult> {
  const args = parseArgs(argv)
  if (!args) return { exitCode: 1, line: 'geonames: failed (usage: [--if-empty])' }
  let databaseUrl: string
  try {
    databaseUrl = loadConfig(env).databaseUrl
  } catch (err) {
    return { exitCode: 1, line: `geonames: failed (config: ${(err as Error).message})` }
  }
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(Object.assign(new Error(), { code: 'timeout' })), timeoutMs)
  })
  try {
    const result = await Promise.race([run(databaseUrl, args.ifEmpty), timeout])
    return result.status === 'skipped'
      ? { exitCode: 0, line: 'geonames: skipped (the table has places)' }
      : { exitCode: 0, line: `geonames: imported ${result.rows} places` }
  } catch (err) {
    return { exitCode: 1, line: `geonames: failed (${failureCode(err)})` }
  } finally {
    clearTimeout(timer)
  }
}

/** A failed download, with a code safe to print. */
export class DownloadError extends Error {
  constructor(readonly code: string) {
    super(`Download failed: ${code}`)
    this.name = 'DownloadError'
  }
}

/** The whole file at `url`, at most MAX_DOWNLOAD_BYTES, within DOWNLOAD_TIMEOUT_MS. */
export async function download(
  url: string,
  fetchFn: typeof fetch = fetch,
  { timeoutMs = DOWNLOAD_TIMEOUT_MS, maxBytes = MAX_DOWNLOAD_BYTES } = {}
): Promise<Buffer> {
  let response: Response
  try {
    response = await fetchFn(url, { signal: AbortSignal.timeout(timeoutMs) })
  } catch (err) {
    throw new DownloadError(
      (err as Error).name === 'TimeoutError' ? 'download_timeout' : 'download_failed'
    )
  }
  if (!response.ok) throw new DownloadError(`http_${response.status}`)
  if (Number(response.headers.get('content-length') ?? 0) > maxBytes)
    throw new DownloadError('download_too_big')
  const chunks: Buffer[] = []
  let size = 0
  try {
    // The body's chunks are bytes (Uint8Array), whatever the lib typings say.
    for await (const chunk of (response.body ?? []) as AsyncIterable<Uint8Array>) {
      size += chunk.length
      if (size > maxBytes) throw new DownloadError('download_too_big')
      chunks.push(Buffer.from(chunk))
    }
  } catch (err) {
    if (err instanceof DownloadError) throw err
    throw new DownloadError(
      (err as Error).name === 'TimeoutError' ? 'download_timeout' : 'download_failed'
    )
  }
  return Buffer.concat(chunks)
}
