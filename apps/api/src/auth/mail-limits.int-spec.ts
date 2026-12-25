import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearTables, openTestDb, type TestDb } from '../../test/int-db.js'
import { accountMails } from '../db/schema.js'
import {
  ACCOUNT_MAILS_PER_DAY,
  ALL_MAILS_PER_DAY,
  MAILS_PER_HOUR,
  MailLimits,
  type MailPurpose
} from './mail-limits.js'

const HOUR = 60 * 60_000
const START = Date.parse('2026-12-24T12:00:00Z')

let testDb: TestDb
let now = START
let limits: MailLimits
beforeAll(async () => {
  testDb = await openTestDb()
  limits = new MailLimits(testDb.db, 'secret', () => new Date(now))
})
afterAll(() => testDb.close())
beforeEach(async () => {
  now = START
  await clearTables(testDb.db, 'account_mails')
})

/** How many of so many requests at once get a mail. */
async function atOnce(count: number, purpose: MailPurpose, email: (i: number) => string) {
  const granted = await Promise.all(
    Array.from({ length: count }, (_, i) => limits.reserve(email(i), purpose))
  )
  return granted.filter(Boolean).length
}
const fill = (count: number, purpose: MailPurpose, at = now) =>
  testDb.db.insert(accountMails).values(
    Array.from({ length: count }, (_, i) => ({
      addressHash: String(i).padStart(64, '0'),
      purpose,
      reservedAt: new Date(at + i)
    }))
  )

describe('mails to one address', () => {
  it('are three an hour and five a day, for each purpose', async () => {
    const send = (purpose: MailPurpose) => limits.reserve('jan@example.com', purpose)
    for (let i = 0; i < 3; i++) expect(await send('account')).toBe(true)
    expect(await send('account')).toBe(false)
    expect(await send('reset')).toBe(true)
    now += HOUR + 1
    expect([await send('account'), await send('account'), await send('account')]).toEqual([
      true,
      true,
      false
    ])
    now += 23 * HOUR
    expect(await send('account')).toBe(true)
  })

  it('count together whatever the case, or the tag after a plus', async () => {
    const same = ['jan@example.com', 'JAN@example.com', 'jan+a@example.com', 'jan+b+c@example.com']
    const granted = []
    for (const email of same) granted.push(await limits.reserve(email, 'account'))
    expect(granted).toEqual([true, true, true, false])
    expect(await limits.reserve('janusz@example.com', 'account')).toBe(true)
    expect(await limits.reserve('+jan@example.com', 'account')).toBe(true)
    expect(await limits.reserve('+ola@example.com', 'account')).toBe(true)
  })

  it('count together in Gmail wherever the dots are', async () => {
    const same = [
      'jan.k@gmail.com',
      'j.a.n.k@gmail.com',
      'JanK+x.y@googlemail.com',
      'jank@gmail.com'
    ]
    const granted = []
    for (const email of same) granted.push(await limits.reserve(email, 'account'))
    expect(granted).toEqual([true, true, true, false])
    // Elsewhere a dot can make another inbox.
    for (const email of ['jan.k@example.com', 'j.ank@example.com', 'jank@gmail.com.example'])
      for (let i = 0; i < 3; i++) expect(await limits.reserve(email, 'account')).toBe(true)
  })

  it('are no more when asked for at once', async () => {
    expect(await atOnce(10, 'account', () => 'jan@example.com')).toBe(MAILS_PER_HOUR)
  })

  it('are no more when two processes ask at once, as during a deployment', async () => {
    const other = new MailLimits(testDb.db, 'secret', () => new Date(now))
    const granted = await Promise.all(
      Array.from({ length: 10 }, (_, i) =>
        (i % 2 ? other : limits).reserve('jan@example.com', 'account')
      )
    )
    expect(granted.filter(Boolean)).toHaveLength(MAILS_PER_HOUR)
  })

  it('leave no address in the table', async () => {
    await limits.reserve('jan@example.com', 'account')
    const [row] = await testDb.db.select().from(accountMails)
    expect(row?.addressHash).toMatch(/^[0-9a-f]{64}$/)
    const other = new MailLimits(testDb.db, 'another secret', () => new Date(now))
    await other.reserve('jan@example.com', 'account')
    const rows = await testDb.db.select().from(accountMails)
    expect(new Set(rows.map(({ addressHash }) => addressHash)).size).toBe(2)
  })
})

describe('mails to everyone', () => {
  it('leave the last part of the day for new passwords, also at once', async () => {
    await fill(ACCOUNT_MAILS_PER_DAY - 2, 'account')
    expect(await atOnce(6, 'account', (i) => `a${i}@example.com`)).toBe(2)
    await fill(ALL_MAILS_PER_DAY - ACCOUNT_MAILS_PER_DAY - 2, 'reset')
    expect(await atOnce(6, 'reset', (i) => `r${i}@example.com`)).toBe(2)
  })

  it('stop sign-ups when new passwords have used up the day', async () => {
    await fill(ALL_MAILS_PER_DAY, 'reset')
    expect(await limits.reserve('jan@example.com', 'account')).toBe(false)
    expect(await limits.fullUntil('account')).toEqual(new Date(START + 24 * HOUR))
  })

  it('have room again when the oldest one that counts is a day old', async () => {
    expect(await limits.fullUntil('account')).toBeNull()
    await fill(ACCOUNT_MAILS_PER_DAY + 1, 'account')
    now += HOUR
    // The second of 61: once it has gone, 59 are left.
    expect(await limits.fullUntil('account')).toEqual(new Date(START + 1 + 24 * HOUR))
    expect(await limits.fullUntil('reset')).toBeNull()
    now = START + 1 + 24 * HOUR
    expect(await limits.fullUntil('account')).toBeNull()
    expect(await limits.reserve('jan@example.com', 'account')).toBe(true)
  })
})
