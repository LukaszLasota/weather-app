import type { INestApplication } from '@nestjs/common'
import { type PushState, accountExportSchema, pushStateSchema } from '@weatherhub/shared'
import { eq } from 'drizzle-orm'
import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ORIGIN,
  addSession,
  addSignedIn,
  authConfig,
  startAccountApp
} from '../../test/accounts.js'
import type { App } from '../../test/api-test-app.js'
import { clearTables, openTestDb, testDatabaseUrl, type TestDb } from '../../test/int-db.js'
import { pushConfig, subscribed } from '../../test/push.js'
import { accountData, pushTargets, sessions } from '../db/schema.js'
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
const resume = (who = jan, target = subscribed().target, publicKey = config.publicKey) =>
  call('post', '/push/resume', who).send({ accountId: who.id, publicKey, target })
/** From a service worker: without a session. */
const move = (before: string, target = subscribed().target, origin = ORIGIN) =>
  request(app.getHttpServer())
    .put('/api/push/address')
    .set({ 'X-Forwarded-For': `198.51.100.${visitor}`, Origin: origin })
    .send({ before, target })
const test = (who = jan) => call('post', '/push/test', who).send({ accountId: who.id })
const rows = () => testDb.db.select().from(pushTargets)
const choose = (settings: unknown, who = jan) =>
  call('put', '/push/settings', who).send({ accountId: who.id, settings })
const place = (id: number) => ({
  id,
  names: { pl: `Miejsce ${id}` },
  admin1: null,
  country: 'Polska',
  latitude: 50.06,
  longitude: 19.94
})
/** Saves "my places", over `version`. */
const savePlaces = (ids: number[], version = 0) =>
  call('put', '/data')
    .send({
      accountId: jan.id,
      version,
      saveId: randomUUID(),
      places: ids.map(place),
      settings: null
    })
    .expect(200)

describe('turning notifications on and off', () => {
  it('starts off, with the key to subscribe with', async () => {
    expect(await state()).toEqual({
      publicKey: config.publicKey,
      on: false,
      elsewhere: false,
      settings: null
    })
  })

  it('turns them on for this device only', async () => {
    const eva = await addSignedIn(testDb.db, { name: 'Ewa', email: 'ewa@example.com' })
    await turnOn().expect(204)
    expect(await state()).toMatchObject({ on: true, elsewhere: false })
    expect(await state(eva)).toMatchObject({ on: false, elsewhere: false })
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

  it('lets nobody in with a session that has run out, and ends when one is shown', async () => {
    await turnOn().expect(204)
    const expiresAt = new Date(Date.now() - 1000)
    await testDb.db.update(sessions).set({ expiresAt }).where(eq(sessions.id, jan.sessionId))
    expect(await rows()).toHaveLength(1)
    await call('get', '/push').expect(401)
    await resume().expect(401)
    // The library deletes the session then. The cookie runs out with it, so that is rare.
    expect(await rows()).toEqual([])
  })

  it('needs someone signed in, the account of the page and our own page', async () => {
    await call('get', '/push', { ...jan, cookie: '' }).expect(401)
    const settings = { places: [], warnings: 1 }
    const { publicKey } = config
    const { target } = subscribed()
    const other = { accountId: 'someone', lang: 'pl', target, settings, publicKey }
    for (const [method, path] of [
      ['put', '/push'],
      ['put', '/push/settings'],
      ['post', '/push/off'],
      ['post', '/push/resume'],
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
    const [at, from, to] = [1, 2, 3].map((day) => `2027-01-0${day}T08:00:00.000Z`) as [
      string,
      string,
      string
    ]
    const warning = { event: 'wind', level: 2, from, to, at } as const
    await testDb.db.update(pushTargets).set({
      told: [{ ...warning, id: 'x', counties: ['1261'], sent: true }],
      weatherFor: '2027-01-02'
    })
    const answer = await call('get', '/export').expect(200)
    expect(accountExportSchema.parse(answer.body).notifications).toEqual([
      {
        device: 'Safari, iPhone',
        service: 'web.push.apple.com',
        lang: 'pl',
        turnedOnAt: expect.any(String) as string,
        told: [warning],
        weatherFor: '2027-01-02'
      }
    ])
    for (const secret of ['/secret', target.keys.auth, target.keys.p256dh])
      expect(answer.text).not.toContain(secret)
  })
})

describe('what notifications are about', () => {
  it('starts with every warning for the places saved by then', async () => {
    await savePlaces([1, 2])
    expect((await state()).settings).toBeNull()
    await turnOn().expect(204)
    await savePlaces([1, 2, 3], 1)
    expect((await state()).settings).toEqual({ places: [1, 2], warnings: 1, weather: [] })
  })

  it('is not decided by turning them on without a place', async () => {
    await turnOn().expect(204)
    expect((await state()).settings).toBeNull()
  })

  it('is what someone chose last, on every device', async () => {
    await savePlaces([1, 2])
    const phone = await addSession(testDb.db, jan.id)
    await choose({ places: [2], warnings: 3 }).expect(200)
    await turnOn(phone).expect(204)
    const settings = { places: [2], warnings: 3, weather: [] }
    expect(await state(phone)).toMatchObject({ on: true, elsewhere: false, settings })
    expect(await state()).toMatchObject({ on: false, elsewhere: true, settings })
    await choose({ places: [], warnings: null }, phone).expect(200)
    expect((await state()).settings).toEqual({ places: [], warnings: null, weather: [] })
    await turnOn(phone).expect(204)
    expect((await state()).settings).toEqual({ places: [], warnings: null, weather: [] })
  })

  it('and the places do not get in the way of each other', async () => {
    // Before the account has saved anything of its own.
    await choose({ places: [1], warnings: 2 }).expect(200)
    await savePlaces([1])
    await savePlaces([1, 2], 1)
    await choose({ places: [1, 2], warnings: 2 }).expect(200)
    const body: unknown = (await call('get', '/data').expect(200)).body
    expect(body).toMatchObject({ version: 2, places: [{ id: 1 }, { id: 2 }] })
    expect(body).not.toHaveProperty('notifications')
    expect((await state()).settings).toEqual({ places: [1, 2], warnings: 2, weather: [] })
  })

  it('changes only what it is told to: another device may have changed the rest', async () => {
    await savePlaces([1, 2])
    const answer = await choose({ warnings: 2 }).expect(200)
    // The rest is what they start with.
    expect(answer.body).toEqual({ places: [1, 2], warnings: 2, weather: [] })
    await choose({ weather: ['frost'] }).expect(200)
    await choose({ places: [2] }).expect(200)
    expect((await state()).settings).toEqual({ places: [2], warnings: 2, weather: ['frost'] })
  })

  it('loses nothing of several saved at once, also as the first of all', async () => {
    const saves = [{ places: [1] }, { warnings: null }, { weather: ['wind'] }]
    const answers = await Promise.all(saves.map((change) => choose(change)))
    expect(answers.map(({ status }) => status)).toEqual([200, 200, 200])
    expect((await state()).settings).toEqual({ places: [1], warnings: null, weather: ['wind'] })
  })

  it('refuses what is no choice', async () => {
    await choose({ places: [1, 1], warnings: 1 }).expect(400)
    await choose({ places: [1], warnings: 4 }).expect(400)
    await choose({ weather: ['frost', 'frost'] }).expect(400)
    expect(await testDb.db.select().from(accountData)).toEqual([])
  })

  it('is in the file of the account', async () => {
    const chosen = async () =>
      accountExportSchema.parse((await call('get', '/export').expect(200)).body)
        .notificationSettings
    expect(await chosen()).toBeNull()
    await choose({ places: [1], warnings: 2 }).expect(200)
    expect(await chosen()).toEqual({ places: [1], warnings: 2, weather: [] })
  })
})

describe('a browser that is still subscribed', () => {
  const told = [{ id: 'x', counties: ['1261'], sent: true }]

  it('belongs to the new session of the same person, with what it was told of', async () => {
    const { target } = subscribed()
    await turnOn(jan, target).expect(204)
    await testDb.db.update(pushTargets).set({ told })
    const back = await addSession(testDb.db, jan.id)
    await resume(back, target).expect(204)
    expect(await state(back)).toMatchObject({ on: true, elsewhere: false })
    expect((await state(jan)).on).toBe(false)
    expect(await rows()).toMatchObject([{ sessionId: back.sessionId, lang: 'pl', told }])
  })

  it('is only read when nothing has changed, which is so on most visits', async () => {
    const { target } = subscribed()
    await turnOn(jan, target).expect(204)
    // A change would have to wait for the end of this, and fail.
    await testDb.db.transaction(async (tx) => {
      await tx.select().from(pushTargets).for('update')
      await resume(jan, target).expect(204)
      await resume(await addSession(testDb.db, jan.id)).expect(204)
    })
    expect(await rows()).toMatchObject([{ sessionId: jan.sessionId }])
  })

  it('has its new keys written down also when the address is the same', async () => {
    const { target } = subscribed()
    await turnOn(jan, target).expect(204)
    const { keys } = subscribed().target
    await resume(jan, { ...target, keys }).expect(204)
    expect(await rows()).toMatchObject([{ endpoint: target.endpoint, ...keys }])
  })

  it('takes the place of another address of this session', async () => {
    const [before, now] = [subscribed().target, subscribed().target]
    await turnOn(jan, before).expect(204)
    await resume(jan, now).expect(204)
    expect(await rows()).toMatchObject([
      { sessionId: jan.sessionId, endpoint: now.endpoint, p256dh: now.keys.p256dh }
    ])
    // The older session of this browser had one too.
    const back = await addSession(testDb.db, jan.id)
    await turnOn(back, before).expect(204)
    await resume(back, now).expect(204)
    expect(await rows()).toMatchObject([{ sessionId: back.sessionId, endpoint: now.endpoint }])
  })

  it('gets no more of what someone else turned on in it', async () => {
    const { target } = subscribed()
    await turnOn(jan, target).expect(204)
    const eva = await addSignedIn(testDb.db, { name: 'Ewa', email: 'ewa@example.com' })
    await resume(eva, target).expect(204)
    expect(await rows()).toEqual([])
    expect((await state(eva)).on).toBe(false)
    // Also when nothing could be sent to it for now.
    await turnOn(jan, target).expect(204)
    await resume(eva, target, 'another').expect(204)
    expect(await rows()).toEqual([])
  })

  it('stays off when it was turned off, or when its key is not ours any more', async () => {
    await resume().expect(204)
    expect(await rows()).toEqual([])
    const { target } = subscribed()
    await turnOn(jan, target).expect(204)
    await resume(jan, subscribed().target, 'another').expect(204)
    expect(await rows()).toMatchObject([{ endpoint: target.endpoint }])
    await resume(jan, { ...target, endpoint: 'https://example.com/push' }).expect(400)
  })

  it('takes several at once', async () => {
    const { target } = subscribed()
    await turnOn(jan, target).expect(204)
    const back = await addSession(testDb.db, jan.id)
    const answers = await Promise.all(Array.from({ length: 5 }, () => resume(back, target)))
    expect(answers.map(({ status }) => status)).toEqual([204, 204, 204, 204, 204])
    expect(await rows()).toMatchObject([{ sessionId: back.sessionId }])
  })
})

describe('a browser that has changed its address', () => {
  it('needs no session, only the address before', async () => {
    const [before, now] = [subscribed().target, subscribed().target]
    await turnOn(jan, before).expect(204)
    await move(before.endpoint, now).expect(204)
    expect(await rows()).toMatchObject([
      { sessionId: jan.sessionId, endpoint: now.endpoint, auth: now.keys.auth }
    ])
    // The same once more, and one that we do not know, get the same answer.
    await move(before.endpoint, now).expect(204)
    await move(subscribed().target.endpoint).expect(204)
    expect(await rows()).toMatchObject([{ endpoint: now.endpoint }])
  })

  it('has one row when the new address is known already', async () => {
    const [before, now] = [subscribed().target, subscribed().target]
    await turnOn(jan, before).expect(204)
    await turnOn(await addSession(testDb.db, jan.id), now).expect(204)
    await move(before.endpoint, now).expect(204)
    expect(await rows()).toMatchObject([{ sessionId: jan.sessionId, endpoint: now.endpoint }])
    await move(now.endpoint, now).expect(204)
    expect(await rows()).toHaveLength(1)
    // Whoever had it before: a push service gives an address to one browser.
    const eva = await addSignedIn(testDb.db, { name: 'Ewa', email: 'ewa@example.com' })
    const theirs = subscribed().target
    await turnOn(eva, theirs).expect(204)
    await move(now.endpoint, theirs).expect(204)
    expect(await rows()).toMatchObject([
      { userId: jan.id, sessionId: jan.sessionId, endpoint: theirs.endpoint }
    ])
  })

  it('is asked for from our own page, and has a push service that we know', async () => {
    const { target } = subscribed()
    await turnOn(jan, target).expect(204)
    await move(target.endpoint, subscribed().target, 'https://evil.example').expect(403)
    await move(target.endpoint, subscribed('https://example.com/push').target).expect(400)
    expect(await rows()).toMatchObject([{ endpoint: target.endpoint }])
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

  it('leaves the address that the browser has given meanwhile', async () => {
    const [before, now] = [subscribed().target, subscribed().target]
    await turnOn(jan, before).expect(204)
    sender.mockImplementation(async () => {
      await move(before.endpoint, now).expect(204)
      throw new PushGoneError()
    })
    await test().expect(409)
    expect(await rows()).toMatchObject([{ endpoint: now.endpoint }])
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
      expect(answer.body).toEqual({
        publicKey: null,
        on: false,
        elsewhere: false,
        settings: null
      })
      const accountId = jan.id
      const on = { accountId, lang: 'pl', target: subscribed().target }
      expect((await ask('put', '/push').send(on).expect(503)).body).toMatchObject({
        error: 'push_unavailable'
      })
      await ask('post', '/push/test').send({ accountId }).expect(503)
      const settings = { places: [], warnings: 1 }
      await ask('put', '/push/settings').send({ accountId, settings }).expect(503)
      await ask('post', '/push/off').send({ accountId }).expect(204)
      expect(await rows()).toEqual([])
    } finally {
      await off.close()
    }
  })
})
