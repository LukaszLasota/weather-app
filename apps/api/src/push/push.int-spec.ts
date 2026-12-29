import type { INestApplication } from '@nestjs/common'
import { type PushState, accountExportSchema, pushStateSchema } from '@weatherhub/shared'
import { eq } from 'drizzle-orm'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { ORIGIN, addSignedIn, authConfig, startAccountApp } from '../../test/accounts.js'
import type { App } from '../../test/api-test-app.js'
import { clearTables, openTestDb, testDatabaseUrl, type TestDb } from '../../test/int-db.js'
import { pushConfig, subscribed } from '../../test/push.js'
import { pushTargets, sessions } from '../db/schema.js'
import { PushFailedError, PushGoneError } from './push-errors.js'
import type { PushSender } from './push-sender.js'

type Person = Awaited<ReturnType<typeof addSignedIn>>
const DELAY_MS = 150
const config = pushConfig(ORIGIN)
const sender = vi.fn<PushSender>()

let testDb: TestDb
let app: INestApplication<App>
let jan: Person
/** A visitor's address of its own for each test, so they do not share one request limit. */
let visitor = 0

const start = (setup: Parameters<typeof startAccountApp>[4]) =>
  startAccountApp(
    testDatabaseUrl(),
    { state: 'on', config: authConfig },
    null,
    () => Promise.resolve(false),
    setup
  )
beforeAll(async () => {
  testDb = await openTestDb()
  app = await start({ setup: { state: 'on', config }, send: sender, delayMs: DELAY_MS })
})
afterAll(async () => {
  await app.close()
  await testDb.close()
})
beforeEach(async () => {
  visitor++
  sender.mockReset().mockResolvedValue()
  await clearTables(testDb.db, 'users')
  jan = await addSignedIn(testDb.db)
})

const call = (
  method: 'get' | 'put' | 'post',
  path: string,
  { cookie } = jan,
  { server = app, origin = ORIGIN } = {}
) => {
  const agent = request(server.getHttpServer())
  return agent[method](`/api/account${path}`).set({
    'X-Forwarded-For': `198.51.100.${visitor}`,
    Origin: origin,
    Cookie: cookie
  })
}

const state = async (who = jan): Promise<PushState> =>
  pushStateSchema.parse((await call('get', '/push', who).expect(200)).body)
const turnOn = (who = jan, target = subscribed().target, lang = 'pl') =>
  call('put', '/push', who).send({ accountId: who.id, lang, target })
const turnOff = (who = jan) => call('post', '/push/off', who).send({ accountId: who.id })
const test = (who = jan) => call('post', '/push/test', who).send({ accountId: who.id })
const rows = () => testDb.db.select().from(pushTargets)

describe('turning notifications on and off', () => {
  it('starts off, with the key to subscribe with', async () => {
    expect(await state()).toEqual({ publicKey: config.publicKey, on: false })
  })

  it('turns them on for this device only', async () => {
    const eva = await addSignedIn(testDb.db, { name: 'Ewa', email: 'ewa@example.com' })
    await turnOn().expect(204)
    expect((await state()).on).toBe(true)
    expect((await state(eva)).on).toBe(false)
    await turnOff(eva).expect(204)
    expect((await state()).on).toBe(true)
  })

  it('keeps the newest address of a device', async () => {
    await turnOn().expect(204)
    const { target } = subscribed()
    await turnOn(jan, target, 'en').expect(204)
    expect(await rows()).toMatchObject([
      { userId: jan.id, sessionId: jan.sessionId, endpoint: target.endpoint, lang: 'en' }
    ])
  })

  it('gives the address of a browser to whoever turned them on there last', async () => {
    const eva = await addSignedIn(testDb.db, { name: 'Ewa', email: 'ewa@example.com' })
    const { target } = subscribed()
    await turnOn(jan, target).expect(204)
    await turnOn(eva, target).expect(204)
    expect((await state()).on).toBe(false)
    expect((await state(eva)).on).toBe(true)
  })

  it('takes several at once', async () => {
    const { target } = subscribed()
    const answers = await Promise.all(Array.from({ length: 5 }, () => turnOn(jan, target)))
    expect(answers.map(({ status }) => status)).toEqual([204, 204, 204, 204, 204])
    expect(await rows()).toHaveLength(1)
  })

  it('turns them off, also when they are', async () => {
    await turnOn().expect(204)
    await turnOff().expect(204)
    await turnOff().expect(204)
    expect((await state()).on).toBe(false)
  })

  it('ends with the session', async () => {
    await turnOn().expect(204)
    await call('post', '/sessions/end')
      .send({ accountId: jan.id, sessionId: jan.sessionId })
      .expect(204)
    expect(await rows()).toEqual([])
  })

  it.each([
    ['another server', { endpoint: 'https://example.com/push' }],
    ['this server', { endpoint: 'https://127.0.0.1/push' }],
    ['no https', { endpoint: 'http://fcm.googleapis.com/fcm/send/abc' }],
    ['a key that is none', { keys: { p256dh: 'A'.repeat(87), auth: 'A'.repeat(22) } }],
    ['a short key', { keys: { p256dh: 'BA', auth: 'A'.repeat(22) } }]
  ])('refuses %s', async (_, wrong) => {
    await turnOn(jan, { ...subscribed().target, ...wrong }).expect(400)
    expect(await rows()).toEqual([])
  })

  it('needs someone signed in, the account of the page and our own page', async () => {
    await call('get', '/push', { ...jan, cookie: '' }).expect(401)
    const other = { accountId: 'someone', lang: 'pl', target: subscribed().target }
    for (const [method, path] of [
      ['put', '/push'],
      ['post', '/push/off'],
      ['post', '/push/test']
    ] as const) {
      const mismatch = await call(method, path).send(other).expect(409)
      expect(mismatch.body).toMatchObject({ error: 'account_mismatch' })
      await call(method, path, jan, { origin: 'https://evil.example' }).send(other).expect(403)
    }
    expect(await rows()).toEqual([])
    expect(sender).not.toHaveBeenCalled()
  })

  it('is in the file of the account, without the address and the keys', async () => {
    const { target } = subscribed('https://web.push.apple.com/secret')
    await testDb.db
      .update(sessions)
      .set({ device: 'Safari, iPhone' })
      .where(eq(sessions.id, jan.sessionId))
    await turnOn(jan, target).expect(204)
    const answer = await call('get', '/export').expect(200)
    expect(accountExportSchema.parse(answer.body).notifications).toEqual([
      {
        device: 'Safari, iPhone',
        service: 'web.push.apple.com',
        lang: 'pl',
        turnedOnAt: expect.any(String) as string
      }
    ])
    for (const secret of ['/secret', target.keys.auth, target.keys.p256dh])
      expect(answer.text).not.toContain(secret)
  })
})

describe('the test notification', () => {
  it('goes to this device after a while, in its language', async () => {
    const { target } = subscribed()
    await turnOn(jan, target, 'en').expect(204)
    const asked = Date.now()
    await test().expect(204)
    // Timers may fire a millisecond early.
    expect(Date.now() - asked).toBeGreaterThanOrEqual(DELAY_MS - 2)
    expect(sender).toHaveBeenCalledExactlyOnceWith(
      target,
      {
        web_push: 8030,
        notification: {
          title: 'Notifications work',
          body: expect.any(String) as string,
          lang: 'en',
          navigate: `${ORIGIN}/en/account/`
        }
      },
      { ttlSeconds: 300, urgency: 'high' }
    )
  })

  it('goes out also when the page has been closed meanwhile', async () => {
    await turnOn().expect(204)
    await expect(test().timeout(DELAY_MS / 3)).rejects.toThrow(/timeout/i)
    expect(sender).not.toHaveBeenCalled()
    await vi.waitFor(() => expect(sender).toHaveBeenCalledOnce())
  })

  it('does not go to a device signed out meanwhile', async () => {
    await turnOn().expect(204)
    const waiting = test().then(({ status, body }) => ({ status, body: body as unknown }))
    await new Promise((resolve) => setTimeout(resolve, DELAY_MS / 3))
    await testDb.db.delete(sessions).where(eq(sessions.id, jan.sessionId))
    expect(await waiting).toMatchObject({ status: 409, body: { error: 'push_off' } })
    expect(sender).not.toHaveBeenCalled()
  })

  it('says at once that they are off', async () => {
    expect((await test().expect(409)).body).toMatchObject({ error: 'push_off' })
  })

  it('turns them off when the browser has given the address up', async () => {
    await turnOn().expect(204)
    sender.mockRejectedValue(new PushGoneError())
    expect((await test().expect(409)).body).toMatchObject({ error: 'push_off' })
    expect((await state()).on).toBe(false)
  })

  it('leaves them on when the push service refuses', async () => {
    await turnOn().expect(204)
    sender.mockRejectedValue(new PushFailedError('fcm.googleapis.com', 'HTTP 500'))
    expect((await test().expect(502)).body).toMatchObject({ error: 'push_failed' })
    expect((await state()).on).toBe(true)
  })

  it('goes 5 times a minute at most, for one account', async () => {
    // Not over the end of a minute: the limit counts by the clock.
    const left = 60_000 - (Date.now() % 60_000)
    if (left < 3000) await new Promise((resolve) => setTimeout(resolve, left + 50))
    await turnOn().expect(204)
    const answers = await Promise.all(Array.from({ length: 7 }, () => test()))
    expect(answers.map(({ status }) => status).sort()).toEqual([204, 204, 204, 204, 204, 429, 429])
    const refused = answers.find(({ status }) => status === 429)!
    expect(refused.body).toMatchObject({ error: 'too_many_attempts' })
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0)
    expect(sender).toHaveBeenCalledTimes(5)
  })
})

describe('without the keys', () => {
  it('says so, and still turns them off', async () => {
    await turnOn().expect(204)
    const off = await start({ setup: { state: 'off' }, send: null })
    try {
      const ask = (method: 'get' | 'put' | 'post', path: string) =>
        call(method, path, jan, { server: off })
      const answer = await ask('get', '/push').expect(200)
      expect(answer.body).toEqual({ publicKey: null, on: false })
      const accountId = jan.id
      const on = { accountId, lang: 'pl', target: subscribed().target }
      expect((await ask('put', '/push').send(on).expect(503)).body).toMatchObject({
        error: 'push_unavailable'
      })
      await ask('post', '/push/test').send({ accountId }).expect(503)
      await ask('post', '/push/off').send({ accountId }).expect(204)
      expect(await rows()).toEqual([])
    } finally {
      await off.close()
    }
  })
})
