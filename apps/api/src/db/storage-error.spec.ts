import { describe, expect, it } from 'vitest'
import { StorageUnavailableError } from './storage-error.js'

describe('StorageUnavailableError', () => {
  it('keeps the database error as the cause, out of the message', () => {
    const cause = new Error("Access denied for user 'weatherhub'@'localhost'")
    const err = new StorageUnavailableError(cause)
    expect(err.message).toBe('Storage unavailable')
    expect(err.name).toBe('StorageUnavailableError')
    expect(err.cause).toBe(cause)
  })
})
