import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, expect, it } from 'vitest'
import { DAY_MS, addSignedIn } from '../../test/accounts.js'
import { clearTables, openTestDb, type TestDb } from '../../test/int-db.js'
import { notify } from '../../test/push.js'
import { accountMails, authVerifications, pushTargets, sessions, users } from '../db/schema.js'
import { AccountCleanup } from './account-cleanup.js'

let testDb: TestDb
beforeAll(async () => {
  testDb = await openTestDb()
  await clearTables(testDb.db, 'users', 'auth_verifications', 'account_mails')
})
afterAll(() => testDb.close())

it('deletes what has run out, and nothing else', async () => {
  const { db } = testDb
  const now = Date.now()
  const at = (days: number) => new Date(now + days * DAY_MS)
  const person = (name: string, emailVerified: boolean, createdAt: Date) =>
    db.insert(users).values({
      id: randomUUID(),
      name,
      email: `${name}@example.com`,
      emailVerified,
      createdAt,
      updatedAt: createdAt
    })
  await addSignedIn(db, { name: 'signed in', email: 'in@example.com', days: 0.01 })
  await addSignedIn(db, { name: 'signed out', email: 'out@example.com', days: -0.01 })
  await notify(db, await addSignedIn(db, { name: 'away', email: 'away@example.com', days: -60 }))
  await person('old', true, at(-400))
  await person('waiting', false, at(-6.9))
  await person('forgotten', false, at(-7.1))
  for (const [identifier, expiresAt] of [
    ['valid', at(0.01)],
    ['ended', at(-0.01)]
  ] as const)
    await db.insert(authVerifications).values({
      id: randomUUID(),
      identifier,
      value: 'x',
      expiresAt,
      createdAt: at(-1),
      updatedAt: at(-1)
    })
  for (const [hash, reservedAt] of [
    ['counts', at(-0.99)],
    ['gone', at(-1.01)]
  ] as const)
    await db.insert(accountMails).values({ addressHash: hash, purpose: 'reset', reservedAt })

  await new AccountCleanup(db, () => now).run()

  const names = await db.select({ name: users.name }).from(users)
  expect(names.map(({ name }) => name).sort()).toEqual([
    'away',
    'old',
    'signed in',
    'signed out',
    'waiting'
  ])
  // An absence alone does not end the notifications of a device.
  expect(await db.$count(sessions)).toBe(2)
  expect(await db.$count(pushTargets)).toBe(1)
  const kept = await db.select({ identifier: authVerifications.identifier }).from(authVerifications)
  expect(kept).toEqual([{ identifier: 'valid' }])
  expect(await db.select({ hash: accountMails.addressHash }).from(accountMails)).toEqual([
    { hash: 'counts' }
  ])
})
