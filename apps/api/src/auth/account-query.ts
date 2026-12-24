import { StorageUnavailableError } from '../db/storage-error.js'
import { withStorageTimeout } from '../db/storage-timeout.js'
import { AccountsUnavailableError } from './auth-errors.js'

/** Two requests got in each other's way; the one given up can go again. */
const CLASHES = new Set(['ER_DUP_ENTRY', 'ER_LOCK_DEADLOCK'])

/** Runs a query, or a transaction, again after a clash with another request. */
export async function retried<T>(run: () => Promise<T>, times = 5): Promise<T> {
  try {
    return await run()
  } catch (error) {
    const code = error instanceof AccountsUnavailableError ? error.code : undefined
    if (times <= 1 || !code || !CLASHES.has(code)) throw error
    return retried(run, times - 1)
  }
}

/** A query with a time limit, whose failure says that accounts are unavailable. */
export async function query<T>(run: () => Promise<T>, timeoutMs?: number): Promise<T> {
  try {
    return await withStorageTimeout(run, timeoutMs)
  } catch (error) {
    throw error instanceof StorageUnavailableError
      ? new AccountsUnavailableError(error.code)
      : error
  }
}
