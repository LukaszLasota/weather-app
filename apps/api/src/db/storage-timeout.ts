import { StorageUnavailableError } from './storage-error.js'

/** Every cache and budget query gets this long, like DbHealth's probe. */
export const STORAGE_TIMEOUT_MS = 2000

/**
 * Runs a database query with a time limit. Any failure, the limit included,
 * becomes a StorageUnavailableError, so a hung database gives a quick 503
 * instead of a hung request. A query past the limit keeps its pool connection
 * until the database answers; the pool is small, so later queries time out
 * the same way meanwhile.
 */
export async function withStorageTimeout<T>(
  query: () => Promise<T>,
  timeoutMs = STORAGE_TIMEOUT_MS
): Promise<T> {
  let timer: NodeJS.Timeout | undefined
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(
      () => reject(new StorageUnavailableError(new Error(`no answer within ${timeoutMs} ms`))),
      timeoutMs
    )
  })
  try {
    // Promise.resolve().then also turns a synchronous throw into a rejection.
    return await Promise.race([Promise.resolve().then(query), timeout])
  } catch (err) {
    throw err instanceof StorageUnavailableError ? err : new StorageUnavailableError(err)
  } finally {
    clearTimeout(timer)
  }
}
