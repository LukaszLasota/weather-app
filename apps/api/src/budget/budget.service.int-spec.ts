import { inspect } from 'node:util'
import { asc } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/mysql2'
import { createConnection } from 'mysql2/promise'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearTables, openTestDb, testDatabaseUrl, type TestDb } from '../../test/int-db.js'
import { upstreamBudget } from '../db/schema.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import { BudgetExhaustedError, BudgetService } from './budget.service.js'

let testDb: TestDb
let budget: BudgetService
beforeAll(async () => {
  testDb = await openTestDb()
  budget = new BudgetService(testDb.db)
})
afterAll(() => testDb.close())
beforeEach(() => clearTables(testDb.db, 'upstream_budget', 'upstream_block'))

const now = new Date('2026-12-17T12:34:56.789Z')
const at = (iso: string) => new Date(iso)

async function rejection(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => undefined,
    (err: unknown) => err
  )
}

async function retryAtOf(promise: Promise<unknown>): Promise<string> {
  const error = await rejection(promise)
  expect(error).toBeInstanceOf(BudgetExhaustedError)
  return (error as BudgetExhaustedError).retryAt.toISOString()
}

async function counters() {
  const rows = await testDb.db
    .select()
    .from(upstreamBudget)
    .orderBy(asc(upstreamBudget.windowKind), asc(upstreamBudget.windowStart))
  return rows.map((row) => `${row.windowKind} ${row.windowStart.toISOString()} ${row.cost}`)
}

describe('BudgetService against MariaDB', () => {
  it('lets a call through on an empty budget', async () => {
    await expect(budget.reserve(2, now)).resolves.toBeUndefined()
  })

  it('records a cost in all four windows and adds later costs up', async () => {
    await budget.record(1.7142857, now)
    await budget.record(1, at('2026-12-17T12:34:59.999Z'))
    expect(await counters()).toEqual([
      'minute 2026-12-17T12:34:00.000Z 2.7143',
      'hour 2026-12-17T12:00:00.000Z 2.7143',
      'day 2026-12-17T00:00:00.000Z 2.7143',
      'month 2026-12-01T00:00:00.000Z 2.7143'
    ])
  })

  it('stops at the minute threshold until the minute ends', async () => {
    await budget.record(299.5, now)
    expect(await retryAtOf(budget.reserve(1, now))).toBe('2026-12-17T12:35:00.000Z')
    await expect(budget.reserve(0.5, now)).resolves.toBeUndefined()
    // The next minute starts a fresh counter.
    await expect(budget.reserve(1, at('2026-12-17T12:35:00.000Z'))).resolves.toBeUndefined()
  })

  it('reports the latest end when several windows are full', async () => {
    // Spread over 20 minutes, so no minute is full, but the hour is.
    for (let minute = 0; minute < 20; minute++)
      await budget.record(125, at(`2026-12-17T12:${String(minute).padStart(2, '0')}:00.000Z`))
    expect(await retryAtOf(budget.reserve(1, now))).toBe('2026-12-17T13:00:00.000Z')
    // A full minute on top of a full hour still waits for the hour.
    await budget.record(300, now)
    expect(await retryAtOf(budget.reserve(1, now))).toBe('2026-12-17T13:00:00.000Z')
  })

  it('stops at the day and month thresholds', async () => {
    await budget.record(5000, at('2026-12-17T01:00:00.000Z'))
    expect(await retryAtOf(budget.reserve(0.1, now))).toBe('2026-12-18T00:00:00.000Z')
    await budget.record(150_000, at('2026-12-02T01:00:00.000Z'))
    expect(await retryAtOf(budget.reserve(0.1, now))).toBe('2027-01-01T00:00:00.000Z')
  })

  it('holds a call to a lower ceiling, leaving the rest of the window to others', async () => {
    await budget.record(3900, at('2026-12-17T01:00:00.000Z'))
    expect(await retryAtOf(budget.reserve(101, now, { day: 4000 }))).toBe(
      '2026-12-18T00:00:00.000Z'
    )
    await expect(budget.reserve(100, now, { day: 4000 })).resolves.toBeUndefined()
    // Without the ceiling the same call fits the day's threshold.
    await expect(budget.reserve(101, now)).resolves.toBeUndefined()
    // A ceiling above the threshold changes nothing.
    await budget.record(1050, at('2026-12-17T02:00:00.000Z'))
    expect(await retryAtOf(budget.reserve(100, now, { day: 9000 }))).toBe(
      '2026-12-18T00:00:00.000Z'
    )
  })

  it('blocks every call until the block ends, and keeps the longer of two blocks', async () => {
    await budget.block(at('2026-12-17T12:44:56.789Z'))
    expect(await retryAtOf(budget.reserve(1, now))).toBe('2026-12-17T12:44:56.789Z')
    await budget.block(at('2026-12-17T12:40:00.000Z'))
    expect(await retryAtOf(budget.reserve(1, now))).toBe('2026-12-17T12:44:56.789Z')
    await budget.block(at('2026-12-17T13:30:00.000Z'))
    expect(await retryAtOf(budget.reserve(1, now))).toBe('2026-12-17T13:30:00.000Z')
    await expect(budget.reserve(1, at('2026-12-17T13:30:00.000Z'))).resolves.toBeUndefined()
  })

  it('takes the later of a block and a full window', async () => {
    await budget.record(300, now)
    await budget.block(at('2026-12-17T12:34:58.000Z'))
    expect(await retryAtOf(budget.reserve(1, now))).toBe('2026-12-17T12:35:00.000Z')
  })

  it('refuses an estimate that alone is over a threshold, also on an empty budget', async () => {
    expect(await retryAtOf(budget.reserve(300.0001, now))).toBe('2026-12-17T12:35:00.000Z')
    await expect(budget.reserve(300, now)).resolves.toBeUndefined()
  })

  it('compares at the column precision, so float sums do not tip the edge', async () => {
    await budget.record(299.9, now)
    await expect(budget.reserve(0.1, now)).resolves.toBeUndefined()
    await budget.record(0.1, now)
    expect(await retryAtOf(budget.reserve(0.0001, now))).toBe('2026-12-17T12:35:00.000Z')
  })

  it('adds up parallel records, also the first one of a new window', async () => {
    await Promise.all(Array.from({ length: 20 }, () => budget.record(0.5, now)))
    expect(await counters()).toEqual([
      'minute 2026-12-17T12:34:00.000Z 10.0000',
      'hour 2026-12-17T12:00:00.000Z 10.0000',
      'day 2026-12-17T00:00:00.000Z 10.0000',
      'month 2026-12-01T00:00:00.000Z 10.0000'
    ])
  })

  it('reports the usage of the windows that hold now, and a block still on', async () => {
    expect(await budget.usage(now)).toEqual({
      windows: {
        minute: { used: 0, limit: 300 },
        hour: { used: 0, limit: 2500 },
        day: { used: 0, limit: 5000 },
        month: { used: 0, limit: 150_000 }
      },
      blockedUntil: null
    })

    await budget.record(1.7142857, at('2026-12-17T12:33:10.000Z'))
    await budget.record(2, now)
    await budget.block(at('2026-12-17T13:00:00.000Z'))
    const usage = await budget.usage(now)
    expect(usage.windows).toEqual({
      minute: { used: 2, limit: 300 },
      hour: { used: 3.7143, limit: 2500 },
      day: { used: 3.7143, limit: 5000 },
      month: { used: 3.7143, limit: 150_000 }
    })
    expect(usage.blockedUntil?.toISOString()).toBe('2026-12-17T13:00:00.000Z')
    // A block that has ended is not reported.
    expect((await budget.usage(at('2026-12-17T13:00:00.000Z'))).blockedUntil).toBeNull()
  })

  it('refuses an invalid block date before touching the database', async () => {
    await expect(budget.block(new Date(Number.NaN))).rejects.toBeInstanceOf(RangeError)
  })

  it('refuses a cost that is negative, not a number or over a month of budget', async () => {
    for (const cost of [-1, Number.NaN, Number.POSITIVE_INFINITY, 150_000.0001, 1e21]) {
      await expect(budget.record(cost, now)).rejects.toBeInstanceOf(RangeError)
      await expect(budget.reserve(cost, now)).rejects.toBeInstanceOf(RangeError)
    }
    expect(await counters()).toEqual([])
  })

  it('cleans up short windows after two days and long ones before the month two months back', async () => {
    await budget.record(1, at('2026-09-30T23:59:00.000Z')) // all four windows go
    await budget.record(1, at('2026-10-01T00:00:00.000Z')) // day and month stay
    await budget.record(1, at('2026-12-15T13:00:00.000Z')) // minute and hour still stay
    expect(await budget.cleanup(now)).toBe(6)
    expect(await counters()).toEqual([
      'minute 2026-12-15T13:00:00.000Z 1.0000',
      'hour 2026-12-15T13:00:00.000Z 1.0000',
      'day 2026-10-01T00:00:00.000Z 1.0000',
      'day 2026-12-15T00:00:00.000Z 1.0000',
      'month 2026-10-01T00:00:00.000Z 1.0000',
      'month 2026-12-01T00:00:00.000Z 1.0000'
    ])
  })

  it('cleans up across the turn of the year', async () => {
    await budget.record(1, at('2026-10-31T12:00:00.000Z')) // goes
    await budget.record(1, at('2026-11-01T12:00:00.000Z')) // day and month stay
    const january = at('2027-01-10T00:00:00.000Z')
    expect(await budget.cleanup(january)).toBe(6)
    expect(await counters()).toEqual([
      'day 2026-11-01T00:00:00.000Z 1.0000',
      'month 2026-11-01T00:00:00.000Z 1.0000'
    ])
  })

  it('cleans up at most limit rows a call', async () => {
    await budget.record(1, at('2026-09-01T00:00:00.000Z'))
    expect(await budget.cleanup(now, 3)).toBe(3)
    expect(await budget.cleanup(now, 3)).toBe(1)
    expect(await budget.cleanup(now, 3)).toBe(0)
  })

  it('gives up on a query that waits longer than 2 s', async () => {
    await budget.record(1, now)
    // Another connection holds the minute row, so the update waits for its lock.
    const other = await createConnection({ uri: testDatabaseUrl() })
    try {
      await other.beginTransaction()
      await other.query("SELECT * FROM upstream_budget WHERE window_kind = 'minute' FOR UPDATE")
      const started = Date.now()
      const error = await rejection(budget.record(1, now))
      expect(error).toBeInstanceOf(StorageUnavailableError)
      expect(Date.now() - started).toBeGreaterThanOrEqual(1900)
      expect(Date.now() - started).toBeLessThan(3000)
    } finally {
      await other.rollback()
      await other.end()
    }
    // The timed-out update still commits once the lock is gone; wait for it,
    // so it cannot land in a later test.
    for (let i = 0; i < 50; i++) {
      if ((await counters())[0]?.endsWith(' 2.0000')) break
      await new Promise((resolve) => setTimeout(resolve, 20))
    }
    expect((await counters())[0]).toMatch(/ 2\.0000$/)
  })

  it('fails closed with a sanitized error when the database is gone', async () => {
    const connection = await createConnection({ uri: testDatabaseUrl() })
    await connection.end()
    const broken = new BudgetService(drizzle({ client: connection }))
    for (const call of [
      broken.reserve(1, now),
      broken.record(1, now),
      broken.block(now),
      broken.cleanup(now)
    ]) {
      const error = (await rejection(call)) as Error
      expect(error).toBeInstanceOf(StorageUnavailableError)
      expect(inspect(error, { depth: 10 })).not.toMatch(/select|insert|delete|upstream_/i)
    }
  })
})
