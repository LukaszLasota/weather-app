import type { INestApplication } from '@nestjs/common'
import {
  type AccountData,
  MAX_SAVED_PLACES,
  accountDataConflictSchema,
  accountDataSchema,
  accountExportSchema,
  apiErrorSchema
} from '@weatherhub/shared'
import { sql } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CLEARED, ORIGIN, addSignedIn, setCookies, startAccountApp } from '../../test/accounts.js'
import type { App } from '../../test/api-test-app.js'
import { clearTables, openTestDb, testDatabaseUrl, type TestDb } from '../../test/int-db.js'
import { accountData, authAccounts, authVerifications, users } from '../db/schema.js'
import { AccountStore } from './account-store.js'
import { NotSignedInError } from './auth-errors.js'
import { SESSION_DAYS } from './auth.js'

let testDb: TestDb
let app: INestApplication<App>
let jan: { id: string; cookie: string }
/** A visitor's address of its own for each test, so they do not share one request limit. */
let visitor = 0
const from = () => ({ 'X-Forwarded-For': `203.0.113.${visitor}` })
beforeAll(async () => {
  testDb = await openTestDb()
  app = await startAccountApp(testDatabaseUrl())
})
afterAll(async () => {
  await app.close()
  await testDb.close()
})
beforeEach(async () => {
  visitor++
  await clearTables(testDb.db, 'users', 'auth_verifications')
  jan = await addSignedIn(testDb.db)
})

const place = (id: number) => ({
  id,
  names: { pl: 'Łódź 🌧', en: 'Lodz' },
  admin1: null,
  country: 'Polska',
  latitude: 51.77,
  longitude: 19.46
})
const settings = { temperatureUnit: 'c', windUnit: 'ms', theme: 'dark' } as const
const data = (version: number, ...ids: number[]): AccountData => ({
  accountId: jan.id,
  version,
  places: ids.map(place),
  settings
})

const get = (path: string, cookie = jan.cookie) =>
  request(app.getHttpServer()).get(`/api/account${path}`).set(from()).set('Cookie', cookie)
const put = (body: object, cookie = jan.cookie) =>
  request(app.getHttpServer())
    .put('/api/account/data')
    .set(from())
    .set('Origin', ORIGIN)
    .set('Cookie', cookie)
    .send(body)
const remove = (accountId: string, cookie = jan.cookie) =>
  request(app.getHttpServer())
    .delete('/api/account')
    .query({ accountId })
    .set(from())
    .set('Origin', ORIGIN)
    .set('Cookie', cookie)
const errorOf = (response: { body: unknown }) => apiErrorSchema.parse(response.body).error

describe('the places and settings of an account', () => {
  it('are empty at version 0 until the first save', async () => {
    const response = await get('/data').expect(200)
    expect(response.body).toEqual({ accountId: jan.id, version: 0, places: [], settings: null })
    expect(response.headers['cache-control']).toBe('no-store')
  })

  it('come back as they were saved, one version later', async () => {
    const saved = await put(data(0, 1, 2)).expect(200)
    expect(saved.body).toEqual(data(1, 1, 2))
    expect((await get('/data').expect(200)).body).toEqual(data(1, 1, 2))
    await put({ ...data(1), settings: null }).expect(200)
    expect((await get('/data')).body).toEqual({ ...data(2), settings: null })
  })

  it('refuse a save over a version it has not seen, and show what is there', async () => {
    await put(data(0, 1)).expect(200)
    await put(data(1, 1, 2)).expect(200)
    for (const version of [0, 1, 3]) {
      const response = await put(data(version, 9)).expect(409)
      expect(accountDataConflictSchema.parse(response.body).current).toEqual(data(2, 1, 2))
    }
    expect((await get('/data')).body).toEqual(data(2, 1, 2))
  })

  it('let one of two devices saving at once win, and tell the other', async () => {
    for (const version of [0, 1, 2]) {
      const answers = await Promise.all([1, 2, 3, 4].map((id) => put(data(version, id))))
      expect(answers.map(({ status }) => status).sort()).toEqual([200, 409, 409, 409])
      const won = accountDataSchema.parse(answers.find(({ status }) => status === 200)?.body)
      expect(won.version).toBe(version + 1)
      expect((await get('/data')).body).toEqual(won)
    }
  })

  it('are never written to, or shown to, another account', async () => {
    const ola = await addSignedIn(testDb.db, { email: 'ola@example.com' })
    await put(data(0, 1)).expect(200)
    const response = await put(data(0, 2), ola.cookie).expect(409)
    expect(errorOf(response)).toBe('account_mismatch')
    expect(response.body).not.toHaveProperty('current')
    expect((await get('/data', ola.cookie)).body).toMatchObject({ version: 0, places: [] })
    expect((await get('/data')).body).toEqual(data(1, 1))
  })

  it('must fit the schema', async () => {
    const many = Array.from({ length: MAX_SAVED_PLACES + 1 }, (_, index) => index + 1)
    const wrong = (extra: object) => ({ ...data(0), places: [{ ...place(1), ...extra }] })
    const bodies = [
      data(0, ...many),
      data(0, 1, 1),
      data(-1),
      wrong({ names: {} }),
      wrong({ names: { pl: '' } }),
      wrong({ names: { pl: 'x'.repeat(201) } }),
      wrong({ names: { pl: '\ud83c' } }),
      wrong({ latitude: 91 }),
      wrong({ id: 0 }),
      { ...data(0), settings: { ...settings, theme: 'pink' } },
      {},
      []
    ]
    for (const body of bodies) {
      const response = await put(body)
      expect(response.status, JSON.stringify(body).slice(0, 200)).toBe(400)
      expect(apiErrorSchema.safeParse(response.body).success).toBe(true)
    }
    await put(data(0, ...many.slice(1))).expect(200)
  })

  it('keep nothing the schema does not name', async () => {
    const extra = { note: 'x' }
    const body = { ...data(0), ...extra, places: [{ ...place(1), ...extra }] }
    expect((await put(body).expect(200)).body).toEqual(data(1, 1))
    const [row] = await testDb.db.select().from(accountData)
    expect(JSON.stringify(row)).not.toContain('note')
  })

  it('answer a broken or huge body in the shape of every other error', async () => {
    const send = (body: string) => put({}).set('Content-Type', 'application/json').send(body)
    expect(errorOf(await send('{"accountId":').expect(400))).toBe('Bad Request')
    expect(errorOf(await send(`"${'x'.repeat(200_000)}"`).expect(413))).toBe('Payload Too Large')
  })

  it('are not saved for someone deleted since the session was checked', async () => {
    const store = new AccountStore(testDb.db)
    const nobody = { ...data(0, 1), accountId: randomUUID() }
    await expect(store.write(nobody)).rejects.toThrow(NotSignedInError)
  })

  it('need a session', async () => {
    for (const path of ['/data', '/export']) await get(path, 'x=1').expect(401)
    await put(data(0), 'x=1').expect(401)
    await remove(jan.id, 'x=1').expect(401)
  })
})

/** Every row of every table that mentions the text, as `table`. */
async function tablesWith(text: string): Promise<string[]> {
  const found: string[] = []
  const [tables] = (await testDb.db.execute(sql`SHOW TABLES`)) as unknown as [
    Record<string, string>[]
  ]
  for (const table of tables.map((row) => Object.values(row)[0]!)) {
    const [rows] = await testDb.db.execute(sql`SELECT * FROM ${sql.identifier(table)}`)
    if (JSON.stringify(rows).includes(text)) found.push(table)
  }
  return found
}

/** One of everything that can be kept for a person. */
async function fill(userId: string, email: string) {
  const times = { createdAt: new Date(), updatedAt: new Date() }
  const methods = [
    { providerId: 'google', accountId: `google-${email}` },
    { providerId: 'credential', accountId: userId, password: 'salt:hash' }
  ]
  for (const method of methods)
    await testDb.db.insert(authAccounts).values({ id: randomUUID(), userId, ...method, ...times })
  await testDb.db.insert(authVerifications).values({
    id: randomUUID(),
    identifier: `reset-password:${randomUUID()}`,
    value: userId,
    expiresAt: new Date(),
    ...times
  })
}

describe('the export', () => {
  it('is a file with everything kept, but the password hash and the tokens', async () => {
    await fill(jan.id, 'jan@example.com')
    await put(data(0, 1)).expect(200)
    const response = await get('/export').expect(200)
    expect(response.headers['content-disposition']).toBe(
      'attachment; filename="weatherhub-account.json"'
    )
    expect(response.headers['cache-control']).toBe('no-store')
    const file = accountExportSchema.parse(response.body)
    expect(file.account.email).toBe('jan@example.com')
    expect(
      file.signInMethods.map(({ method, providerAccountId }) => [method, providerAccountId]).sort()
    ).toEqual([
      ['google', 'google-jan@example.com'],
      ['password', null]
    ])
    expect(file.sessions).toHaveLength(1)
    expect(file).toMatchObject({ places: [place(1)], settings })
    expect(response.text).not.toMatch(/salt:hash|token/)
  })

  it('works before the first save', async () => {
    const file = accountExportSchema.parse((await get('/export').expect(200)).body)
    expect(file).toMatchObject({ signInMethods: [], places: [], settings: null })
  })
})

describe('deleting the account', () => {
  it('leaves nothing of the person in any table, and everything of others', async () => {
    const ola = await addSignedIn(testDb.db, { name: 'Ola', email: 'ola@example.com' })
    for (const [person, email] of [
      [jan, 'jan@example.com'],
      [ola, 'ola@example.com']
    ] as const) {
      await fill(person.id, email)
      await put({ ...data(0, 1), accountId: person.id }, person.cookie).expect(200)
    }
    const everywhere = ['account_data', 'auth_accounts', 'auth_verifications', 'sessions', 'users']
    expect(await tablesWith(jan.id)).toEqual(everywhere)

    const response = await remove(jan.id).expect(204)
    expect(setCookies(response).some((cookie) => CLEARED.test(cookie))).toBe(true)
    expect(await tablesWith(jan.id)).toEqual([])
    expect(await tablesWith('jan@example.com')).toEqual([])
    await get('').expect(401)

    expect(await tablesWith(ola.id)).toEqual(everywhere)
    await get('', ola.cookie).expect(200)
  })

  it('needs a sign-in from the last ten minutes', async () => {
    const ola = await addSignedIn(testDb.db, { email: 'ola@example.com', minutesAgo: 11 })
    const response = await remove(ola.id, ola.cookie).expect(403)
    expect(errorOf(response)).toBe('session_not_fresh')
    // Renewing a session does not make it a new sign-in.
    const old = { days: SESSION_DAYS - 2, minutesAgo: 2 * 24 * 60 }
    const iga = await addSignedIn(testDb.db, { email: 'iga@example.com', ...old })
    const renewed = await remove(iga.id, iga.cookie).expect(403)
    expect(setCookies(renewed)).toHaveLength(1)
    const ewa = await addSignedIn(testDb.db, { email: 'ewa@example.com', minutesAgo: 9 })
    await remove(ewa.id, ewa.cookie).expect(204)
    expect(await testDb.db.$count(users)).toBe(3)
  })

  it('refuses when the page shows another account than the one signed in', async () => {
    const response = await remove(randomUUID()).expect(409)
    expect(errorOf(response)).toBe('account_mismatch')
    await remove('').expect(400)
    expect(await testDb.db.$count(users)).toBe(1)
  })
})
