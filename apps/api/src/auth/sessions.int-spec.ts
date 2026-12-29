import type { INestApplication } from '@nestjs/common'
import {
  MAX_LISTED_SESSIONS,
  accountSchema,
  accountSessionsSchema,
  apiErrorSchema
} from '@weatherhub/shared'
import { eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import {
  CLEARED,
  DAY_MS,
  ORIGIN,
  addSignedIn,
  sessionCookie,
  setCookies,
  startAccountApp
} from '../../test/accounts.js'
import type { App } from '../../test/api-test-app.js'
import { clearTables, openTestDb, testDatabaseUrl, type TestDb } from '../../test/int-db.js'
import { notify } from '../../test/push.js'
import { pushTargets, sessions } from '../db/schema.js'
import { SESSION_DAYS } from './auth.js'

const FIREFOX = 'Mozilla/5.0 (X11; Linux x86_64; rv:146.0) Gecko/20100101 Firefox/146.0'

let testDb: TestDb
let app: INestApplication<App>
let jan: Awaited<ReturnType<typeof addSignedIn>>
/** A visitor's address of its own for each test, so they do not share one request limit. */
let visitor = 0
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
  await clearTables(testDb.db, 'users')
  jan = await addSignedIn(testDb.db)
})

const send = (method: 'get' | 'post', path: string, cookie = jan.cookie, userAgent = '') => {
  const agent = request(app.getHttpServer())
  return agent[method](`/api/account${path}`).set({
    'X-Forwarded-For': `198.51.100.${visitor}`,
    Origin: ORIGIN,
    'User-Agent': userAgent,
    Cookie: cookie
  })
}
const list = async (cookie?: string) =>
  accountSessionsSchema.parse((await send('get', '/sessions', cookie).expect(200)).body).sessions
const end = (sessionId: string, { accountId = jan.id, cookie = jan.cookie } = {}) =>
  send('post', '/sessions/end', cookie).send({ accountId, sessionId })

/** Another device of Jan's, last used `daysAgo`. */
async function addDevice(device: string | null, daysAgo = 0, days = SESSION_DAYS - daysAgo) {
  const [id, token, now] = [randomUUID(), randomUUID(), Date.now()]
  const updatedAt = new Date(now - daysAgo * DAY_MS)
  await testDb.db.insert(sessions).values({
    id,
    userId: jan.id,
    token,
    device,
    expiresAt: new Date(now + days * DAY_MS),
    createdAt: new Date(now - 20 * DAY_MS),
    updatedAt
  })
  return { id, token, cookie: sessionCookie(token), updatedAt }
}
const stored = async (sessionId: string) => {
  const [row] = await testDb.db.select().from(sessions).where(eq(sessions.id, sessionId))
  return row
}

describe('the list of devices', () => {
  it('has this one first, then those used last, and none that has ended', async () => {
    const old = await addDevice(null, 9)
    const phone = await addDevice('Safari, iPhone', 2)
    await addDevice('Edge, Windows', 1, -0.01)
    await addSignedIn(testDb.db, { email: 'ola@example.com' })
    const response = await send('get', '/sessions').expect(200)
    expect(response.headers['cache-control']).toBe('no-store')
    const { sessions: found } = accountSessionsSchema.parse(response.body)
    expect(found.map(({ id, device, current }) => [id, device, current])).toEqual([
      [jan.sessionId, null, true],
      [phone.id, 'Safari, iPhone', false],
      [old.id, null, false]
    ])
    expect(found[1]!.lastUsedAt).toBe(phone.updatedAt.toISOString())
    expect(new Date(found[1]!.signedInAt).getTime()).toBeLessThan(phone.updatedAt.getTime())
    expect(response.text).not.toContain(phone.token)
    // From the phone, the phone is this one.
    expect((await list(phone.cookie)).map(({ id }) => id)).toEqual([
      phone.id,
      jan.sessionId,
      old.id
    ])
  })

  it('has a device that is signed out by itself while it still gets notifications', async () => {
    const away = await addDevice('Safari, iPhone', 40, -10)
    await notify(testDb.db, { id: jan.id, sessionId: away.id })
    expect((await list()).map(({ id, expired }) => [id, expired])).toEqual([
      [jan.sessionId, false],
      [away.id, true]
    ])
    await end(away.id).expect(204)
    expect(await list()).toHaveLength(1)
    expect(await testDb.db.$count(pushTargets)).toBe(0)
  })

  it('is empty after signing out everywhere, notifications included', async () => {
    const away = await addDevice('Safari, iPhone', 40, -10)
    await notify(testDb.db, { id: jan.id, sessionId: away.id })
    await request(app.getHttpServer())
      .post('/api/auth/sign-out-everywhere')
      .set({ 'X-Forwarded-For': `198.51.100.${visitor}`, Origin: ORIGIN, Cookie: jan.cookie })
      .send({ accountId: jan.id })
      .expect(204)
    expect(await testDb.db.$count(pushTargets)).toBe(0)
  })

  it('stops at a number, and has this device also when it was used least', async () => {
    // Half a day ago: too soon for this request to renew it, and so to move it up.
    const last = await addDevice('Chrome, Android', 0.5)
    const away = await addDevice('Safari, iPhone', 40, -10)
    await notify(testDb.db, { id: jan.id, sessionId: away.id })
    const now = new Date()
    await testDb.db.insert(sessions).values(
      Array.from({ length: MAX_LISTED_SESSIONS }, () => ({
        id: randomUUID(),
        userId: jan.id,
        token: randomUUID(),
        expiresAt: new Date(now.getTime() + DAY_MS),
        createdAt: now,
        updatedAt: now
      }))
    )
    const found = await list(last.cookie)
    expect(found).toHaveLength(MAX_LISTED_SESSIONS)
    expect(found[0]).toMatchObject({
      id: last.id,
      current: true,
      lastUsedAt: last.updatedAt.toISOString()
    })
    // The only way to turn those notifications off on their own.
    expect(found[1]).toMatchObject({ id: away.id, expired: true })
  })

  it('needs someone signed in', async () => {
    await send('get', '/sessions', '').expect(401)
    await end(jan.sessionId, { cookie: '' }).expect(401)
  })
})

describe('signing one device out', () => {
  it('ends its session at once and no other, and says so twice', async () => {
    const phone = await addDevice('Safari, iPhone')
    const laptop = await addDevice('Firefox, Linux')
    const response = await end(phone.id).expect(204)
    expect(setCookies(response)).toEqual([])
    await send('get', '', phone.cookie).expect(401)
    await send('get', '', laptop.cookie).expect(200)
    await end(phone.id).expect(204)
    expect((await list()).map(({ id }) => id)).toEqual([jan.sessionId, laptop.id])
  })

  it('takes the cookie along when it is this one', async () => {
    const response = await end(jan.sessionId).expect(204)
    expect(setCookies(response).some((cookie) => CLEARED.test(cookie))).toBe(true)
    await send('get', '').expect(401)
  })

  it('takes the cookie along also when the request has just renewed it', async () => {
    const phone = await addDevice('Safari, iPhone', 2)
    const cookies = setCookies(await end(phone.id, { cookie: phone.cookie }).expect(204))
    // A browser keeps the last one of a name.
    expect(cookies.filter((cookie) => /session_token=/.test(cookie))).toEqual([
      expect.not.stringMatching(CLEARED),
      expect.stringMatching(CLEARED)
    ])
    expect(await stored(phone.id)).toBeUndefined()
  })

  it('reaches no session of someone else', async () => {
    const ola = await addSignedIn(testDb.db, { email: 'ola@example.com' })
    await end(ola.sessionId).expect(204)
    expect(accountSchema.parse((await send('get', '', ola.cookie).expect(200)).body).id).toBe(
      ola.id
    )
    // The page shows Jan, and Ola has signed in meanwhile in another tab.
    const refused = await end(ola.sessionId, { cookie: ola.cookie }).expect(409)
    expect(apiErrorSchema.parse(refused.body).error).toBe('account_mismatch')
    expect(await stored(ola.sessionId)).toBeDefined()
  })

  it('is refused from another site and without an id', async () => {
    await end(jan.sessionId).set('Origin', 'https://elsewhere.example').expect(403)
    await end('').expect(400)
    expect(await stored(jan.sessionId)).toBeDefined()
  })
})

describe('the name of a device', () => {
  const ageOneDay = (sessionId: string) =>
    testDb.db
      .update(sessions)
      .set({ expiresAt: new Date(Date.now() + (SESSION_DAYS - 2) * DAY_MS) })
      .where(eq(sessions.id, sessionId))

  it('comes with the next renewal to a session from before', async () => {
    await send('get', '', jan.cookie, FIREFOX).expect(200)
    expect((await stored(jan.sessionId))!.device).toBeNull()
    await ageOneDay(jan.sessionId)
    await send('get', '', jan.cookie, FIREFOX).expect(200)
    expect((await stored(jan.sessionId))!.device).toBe('Firefox, Linux')
  })

  it('stays when a renewal has none', async () => {
    const phone = await addDevice('Safari, iPhone')
    await ageOneDay(phone.id)
    const before = (await stored(phone.id))!.expiresAt
    await send('get', '', phone.cookie, 'curl/8.5.0').expect(200)
    const after = (await stored(phone.id))!
    expect(after.expiresAt.getTime()).toBeGreaterThan(before.getTime())
    expect(after.device).toBe('Safari, iPhone')
  })
})
