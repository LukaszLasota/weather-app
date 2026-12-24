import type { INestApplication } from '@nestjs/common'
import { accountSchema, apiErrorSchema } from '@weatherhub/shared'
import { eq } from 'drizzle-orm'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { CLEARED, ORIGIN, addSignedIn, setCookies, startAccountApp } from '../../test/accounts.js'
import type { App } from '../../test/api-test-app.js'
import { clearTables, openTestDb, testDatabaseUrl, type TestDb } from '../../test/int-db.js'
import { sessions, users } from '../db/schema.js'
import { SESSION_DAYS } from './auth.js'

let testDb: TestDb
let app: INestApplication<App>
beforeAll(async () => {
  testDb = await openTestDb()
  app = await startAccountApp(testDatabaseUrl())
})
afterAll(async () => {
  await app.close()
  await testDb.close()
})
beforeEach(() => clearTables(testDb.db, 'users'))

/** Someone with a session that ends in so many days; returns their cookie. */
const signedIn = async (days: number) => (await addSignedIn(testDb.db, { days })).cookie
const ANYONE = { accountId: 'someone' }

const account = (cookie: string) =>
  request(app.getHttpServer()).get('/api/account').set('Cookie', cookie)

describe('the account over HTTP', () => {
  it('is the person who is signed in, and never cached', async () => {
    const response = await account(await signedIn(SESSION_DAYS)).expect(200)
    expect(accountSchema.parse(response.body)).toMatchObject({
      name: 'Jan',
      email: 'jan@example.com',
      image: null
    })
    expect(response.headers['cache-control']).toBe('no-store')
    expect(setCookies(response)).toEqual([])
  })

  it('sends the renewed cookie along', async () => {
    const response = await account(await signedIn(SESSION_DAYS - 2)).expect(200)
    expect(setCookies(response)).toHaveLength(1)
    expect(setCookies(response)[0]).toMatch(
      /^__Host-weatherhub\.session_token=[^;]{20,}; Max-Age=2592000; Path=\/; HttpOnly; Secure; SameSite=Lax$/
    )
  })

  it('answers 401 and clears the cookie once the session has ended', async () => {
    const response = await account(await signedIn(-1)).expect(401)
    expect(apiErrorSchema.parse(response.body).error).toBe('not_signed_in')
    expect(setCookies(response).some((cookie) => CLEARED.test(cookie))).toBe(true)
  })

  it('clears the cookie of an ended session on signing out everywhere too', async () => {
    const response = await request(app.getHttpServer())
      .post('/api/auth/sign-out-everywhere')
      .set('Origin', ORIGIN)
      .set('Cookie', await signedIn(-1))
      .send(ANYONE)
      .expect(401)
    expect(apiErrorSchema.parse(response.body).error).toBe('not_signed_in')
    expect(setCookies(response).some((cookie) => CLEARED.test(cookie))).toBe(true)
  })

  it('keeps the sessions of someone else than the page shows', async () => {
    const cookie = await signedIn(SESSION_DAYS)
    const send = (body: object) =>
      request(app.getHttpServer())
        .post('/api/auth/sign-out-everywhere')
        .set('Origin', ORIGIN)
        .set('Cookie', cookie)
        .send(body)
    const response = await send(ANYONE).expect(409)
    expect(apiErrorSchema.parse(response.body).error).toBe('account_mismatch')
    await send({}).expect(400)
    await account(cookie).expect(200)
  })

  it.each(['sign-out', 'sign-out-everywhere'])('is gone after %s', async (action) => {
    const { id: accountId, cookie } = await addSignedIn(testDb.db, { days: SESSION_DAYS })
    const response = await request(app.getHttpServer())
      .post(`/api/auth/${action}`)
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
      .send({ accountId })
      .expect(204)
    expect(setCookies(response).some((value) => CLEARED.test(value))).toBe(true)
    expect(await testDb.db.select().from(sessions)).toEqual([])
    await account(cookie).expect(401)
  })

  it('is refused with 401 when the person was deleted meanwhile', async () => {
    const cookie = await signedIn(SESSION_DAYS)
    await testDb.db.delete(users).where(eq(users.email, 'jan@example.com'))
    await account(cookie).expect(401)
  })
})
