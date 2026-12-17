import { inspect } from 'node:util'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import { describe, expect, it } from 'vitest'
import { StorageUnavailableError } from './storage-error.js'

describe('StorageUnavailableError', () => {
  it('keeps only the code of a wrapped database error', () => {
    const mysqlError = Object.assign(new Error("Access denied for user 'weatherhub'@'db.host'"), {
      code: 'ER_ACCESS_DENIED_ERROR'
    })
    const drizzleError = new DrizzleQueryError(
      'insert into `cache_entries` values (?)',
      ['search:v1:pl:kraków'],
      mysqlError
    )
    const error = new StorageUnavailableError(drizzleError)
    expect(error.message).toBe('Storage unavailable')
    expect(error.name).toBe('StorageUnavailableError')
    expect(error.code).toBe('ER_ACCESS_DENIED_ERROR')
    // What Nest's logger prints for an unhandled error, cause chain included.
    const printed = inspect(error, { depth: 10 })
    expect(printed).toContain('ER_ACCESS_DENIED_ERROR')
    for (const secret of ['kraków', 'weatherhub', 'db.host', 'insert into'])
      expect(printed).not.toContain(secret)
  })

  it('says unknown when the error has no code', () => {
    expect(new StorageUnavailableError(new Error('user@host')).code).toBe('unknown')
  })
})
