import { describe, expect, it } from 'vitest'
import { StorageUnavailableError } from './storage-error.js'
import { withStorageTimeout } from './storage-timeout.js'

describe('withStorageTimeout', () => {
  it('returns the query result', async () => {
    await expect(withStorageTimeout(() => Promise.resolve(42))).resolves.toBe(42)
  })

  it('wraps a failure, a synchronous throw included, keeping the cause', async () => {
    const cause = new Error("Access denied for user 'u'@'h'")
    for (const query of [
      () => Promise.reject(cause),
      (): Promise<never> => {
        throw cause
      }
    ]) {
      const error = (await withStorageTimeout(query).catch((err: unknown) => err)) as Error
      expect(error).toBeInstanceOf(StorageUnavailableError)
      expect(error.cause).toBe(cause)
    }
  })

  it('gives up after the time limit', async () => {
    const error = await withStorageTimeout(() => new Promise(() => {}), 20).catch(
      (err: unknown) => err
    )
    expect(error).toBeInstanceOf(StorageUnavailableError)
  })
})
