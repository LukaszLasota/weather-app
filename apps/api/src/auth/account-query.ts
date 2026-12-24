import { StorageUnavailableError } from '../db/storage-error.js'
import { withStorageTimeout } from '../db/storage-timeout.js'
import { AccountsUnavailableError } from './auth-errors.js'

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
