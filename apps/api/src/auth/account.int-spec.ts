import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import { accountSchema, apiErrorSchema } from '@weatherhub/shared'
import { eq } from 'drizzle-orm'
import { createHmac, randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { AppModule } from '../app.module.js'
import { SESSION_DAYS } from './auth.js'
import { configureApp } from '../configure-app.js'
import { sessions, users } from '../db/schema.js'
import type { App } from '../../test/api-test-app.js'
import { clearTables, openTestDb, testDatabaseUrl, type TestDb } from '../../test/int-db.js'

const ORIGIN = 'https://weather.example'
const SECRET = 'an-invented-secret-for-the-tests-0123456789'
const DAY_MS = 24 * 60 * 60 * 1000
const CLEARED = /^__Host-weatherhub\.session_token=;.*Max-Age=0/

let testDb: TestDb
let app: INestApplication<App>
beforeAll(async () => {
  testDb = await openTestDb()
  const moduleRef = await Test.createTestingModule({
    imports: [
      AppModule.forRoot({
        databaseUrl: testDatabaseUrl(),
        port: 3001,
        version: '9.9.9',
        auth: {
          state: 'on',
          config: { origin: ORIGIN, secret: SECRET, google: null, github: null, mail: null }
        }
      })
    ]
  }).compile()
  app = moduleRef.createNestApplication<INestApplication<App>>({ logger: false })
  configureApp(app)
  await app.init()
})
afterAll(async () => {
  await app.close()
  await testDb.close()
})
beforeEach(() => clearTables(testDb.db, 'users'))

/** Someone with a session that ends in so many days; returns their cookie. */
async function signedIn(days: number): Promise<string> {
  const now = new Date()
  const [id, token] = [randomUUID(), randomUUID()]
  const times = { createdAt: now, updatedAt: now }
  await testDb.db.insert(users).values({ id, name: 'Jan', email: 'jan@example.com', ...times })
  const expiresAt = new Date(now.getTime() + days * DAY_MS)
  await testDb.db.insert(sessions).values({ id, userId: id, token, expiresAt, ...times })
  const signature = createHmac('sha256', SECRET).update(token).digest('base64')
  return `__Host-weatherhub.session_token=${encodeURIComponent(`${token}.${signature}`)}`
}

const account = (cookie: string) =>
  request(app.getHttpServer()).get('/api/account').set('Cookie', cookie)
const setCookies = (response: { headers: Record<string, unknown> }) =>
  (response.headers['set-cookie'] ?? []) as string[]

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
      .expect(401)
    expect(apiErrorSchema.parse(response.body).error).toBe('not_signed_in')
    expect(setCookies(response).some((cookie) => CLEARED.test(cookie))).toBe(true)
  })

  it.each(['sign-out', 'sign-out-everywhere'])('is gone after %s', async (action) => {
    const cookie = await signedIn(SESSION_DAYS)
    const response = await request(app.getHttpServer())
      .post(`/api/auth/${action}`)
      .set('Origin', ORIGIN)
      .set('Cookie', cookie)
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
