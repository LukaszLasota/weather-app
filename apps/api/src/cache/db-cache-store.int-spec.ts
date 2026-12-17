import { inspect } from 'node:util'
import { drizzle } from 'drizzle-orm/mysql2'
import { createConnection } from 'mysql2/promise'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearTables, openTestDb, testDatabaseUrl, type TestDb } from '../../test/int-db.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import type { StoredEntry } from './cache-store.js'
import { DbCacheStore } from './db-cache-store.js'

let testDb: TestDb
let store: DbCacheStore
beforeAll(async () => {
  testDb = await openTestDb()
  store = new DbCacheStore(testDb.db)
})
afterAll(() => testDb.close())
beforeEach(() => clearTables(testDb.db, 'cache_entries'))

const T0 = Date.parse('2026-12-17T12:00:00.123Z')
function entry(value: unknown, staleUntil = T0 + 7_200_000): StoredEntry {
  return {
    value,
    fetchedAt: new Date(T0),
    freshUntil: new Date(T0 + 3_600_000),
    staleUntil: new Date(staleUntil)
  }
}

describe('DbCacheStore against MariaDB', () => {
  it('returns what was stored: an object, and the same dates to the millisecond', async () => {
    const stored = entry({ name: 'Kraków', temps: [1.5, -2], nested: { ok: true } })
    await store.set('search:v1:pl:kraków', stored)
    expect(await store.get('search:v1:pl:kraków')).toEqual(stored)
  })

  it('returns undefined for a missing key', async () => {
    expect(await store.get('forecast:v1:0.0:0.0')).toBeUndefined()
  })

  it('replaces an entry on a second set', async () => {
    await store.set('k', entry({ v: 1 }))
    const second = { ...entry({ v: 2 }), fetchedAt: new Date(T0 + 1000) }
    await store.set('k', second)
    expect(await store.get('k')).toEqual(second)
  })

  it('keeps keys that differ only in accents or case apart', async () => {
    await store.set('search:v1:pl:krakow', entry({ v: 'ascii' }))
    await store.set('search:v1:pl:kraków', entry({ v: 'accent' }))
    await store.set('search:v1:pl:KRAKOW', entry({ v: 'upper' }))
    expect((await store.get('search:v1:pl:krakow'))?.value).toEqual({ v: 'ascii' })
    expect((await store.get('search:v1:pl:kraków'))?.value).toEqual({ v: 'accent' })
    expect((await store.get('search:v1:pl:KRAKOW'))?.value).toEqual({ v: 'upper' })
  })

  it('deletes only entries past staleUntil, at most limit of them', async () => {
    for (const n of [1, 2, 3]) await store.set(`old${n}`, entry({ n }, T0 - n))
    await store.set('edge', entry({ n: 0 }, T0))
    await store.set('new', entry({ n: 4 }, T0 + 1))
    expect(await store.deleteExpired(new Date(T0), 2)).toBe(2)
    expect(await store.deleteExpired(new Date(T0), 2)).toBe(1)
    expect(await store.deleteExpired(new Date(T0), 2)).toBe(0)
    expect(await store.get('edge')).toBeDefined()
    expect(await store.get('new')).toBeDefined()
  })

  it('returns a JSON string or number value as it was stored', async () => {
    for (const value of ['x', '{"not":"parsed"}', 1.5]) {
      await store.set('k', entry(value))
      expect((await store.get('k'))?.value).toEqual(value)
    }
  })

  it('gives up on a query that waits longer than 2 s', async () => {
    await store.set('locked', entry({ v: 1 }))
    // Another connection holds the row, so the update waits for its lock.
    const other = await createConnection({ uri: testDatabaseUrl() })
    try {
      await other.beginTransaction()
      await other.query("SELECT * FROM cache_entries WHERE cache_key = 'locked' FOR UPDATE")
      const started = Date.now()
      const error: unknown = await store.set('locked', entry({ v: 2 })).catch((err: unknown) => err)
      expect(error).toBeInstanceOf(StorageUnavailableError)
      expect(Date.now() - started).toBeGreaterThanOrEqual(1900)
      expect(Date.now() - started).toBeLessThan(3000)
    } finally {
      await other.rollback()
      await other.end()
    }
  })

  it('wraps a database error without its message', async () => {
    // A closed connection fails every query.
    const connection = await createConnection({ uri: testDatabaseUrl() })
    await connection.end()
    const broken = new DbCacheStore(drizzle({ client: connection }))
    const error = (await broken.get('k').catch((err: unknown) => err)) as Error
    expect(error).toBeInstanceOf(StorageUnavailableError)
    expect(error.message).toBe('Storage unavailable')
    // Drizzle's own error would carry the SQL and the key in its parameters.
    expect(inspect(error, { depth: 10 })).not.toMatch(/select|cache_entries|`k`/i)
  })
})
