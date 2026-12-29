import { Logger } from '@nestjs/common'
import type { MeteoWarning, PushSettings } from '@weatherhub/shared'
import { eq } from 'drizzle-orm'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { addSession, addSignedIn } from '../../test/accounts.js'
import { clearTables, openTestDb, type TestDb } from '../../test/int-db.js'
import { pushConfig, subscribed } from '../../test/push.js'
import { accountData, pushTargets } from '../db/schema.js'
import { PushFailedError, PushGoneError } from './push-errors.js'
import type { PushSender } from './push-sender.js'
import { PushStore } from './push-store.js'
import { WarningNotifier } from './warning-notifier.js'

const config = pushConfig()
const TICK_MS = 5 * 60_000
const KRAKOW = { id: 1, code: '1261', latitude: 50, longitude: 20 }
const MIELEC = { id: 2, code: '1811', latitude: 50.3, longitude: 21.4 }
const PRAGUE = { id: 3, code: null, latitude: 50.1, longitude: 14.4 }
const NAMES = { 1: 'Kraków', 2: 'Mielec', 3: 'Praga' } as Record<number, string>

let testDb: TestDb
/** Tuesday, 16:40 in Poland. */
let now: Date
let list: MeteoWarning[] | null
const send = vi.fn<PushSender>()
const weather = vi.fn(() => Promise.resolve(list))
const at = (latitude: number) => {
  const found = [KRAKOW, MIELEC].find((one) => one.latitude === latitude)
  return found ? { code: found.code, name: '', voivodeship: '12' as const } : null
}
/** A process of the API: during a deployment there are two. */
const notifier = (setup = { state: 'on', config } as const) =>
  new WarningNotifier(setup, new PushStore(testDb.db), send, { weather }, { at }, () => now)
const run = (minutes = 0) => {
  now = new Date(now.getTime() + minutes * 60_000)
  return notifier().run()
}

const hours = (count: number) => new Date(now.getTime() + count * 3_600_000).toISOString()
const wind = (more: Partial<MeteoWarning> = {}): MeteoWarning => ({
  id: 'Kr1',
  event: 'Silny wiatr',
  level: 1,
  probability: 80,
  from: hours(-1),
  to: hours(20),
  publishedAt: hours(-1),
  text: 'Wieje.',
  comment: null,
  counties: [KRAKOW.code, MIELEC.code],
  ...more
})
/** Each message sent so far: where to, and what it says. */
const sent = () =>
  send.mock.calls.map(([{ endpoint }, { notification }]) => [endpoint, notification.title])

async function save(
  userId: string,
  settings: Omit<PushSettings, 'weather'> | null,
  places = [KRAKOW, MIELEC, PRAGUE]
) {
  await testDb.db.insert(accountData).values({
    userId,
    version: 1,
    places: places.map(({ id, latitude, longitude }) => ({
      id,
      names: { pl: NAMES[id] },
      admin1: null,
      country: null,
      latitude,
      longitude
    })),
    notifications: settings,
    saves: [],
    updatedAt: now
  })
}
async function turnOn({ id, sessionId }: { id: string; sessionId: string }) {
  const { target } = subscribed()
  await new PushStore(testDb.db).save(id, sessionId, 'pl', target)
  return target.endpoint
}

beforeAll(async () => {
  testDb = await openTestDb()
})
afterAll(() => testDb.close())
beforeEach(async () => {
  now = new Date('2026-12-29T15:40:00Z')
  list = [wind()]
  send.mockReset().mockResolvedValue()
  weather.mockClear()
  await clearTables(testDb.db, 'users')
})
afterEach(() => vi.restoreAllMocks())

describe('the warnings sent', () => {
  it('go once to each device of a person, for the places chosen', async () => {
    const jan = await addSignedIn(testDb.db)
    await save(jan.id, { places: [1, 3], warnings: 1 })
    const devices = [await turnOn(jan), await turnOn(await addSession(testDb.db, jan.id))]
    await run()
    await run(5)
    expect(send).toHaveBeenCalledTimes(2)
    expect(sent().map(([endpoint]) => endpoint)).toEqual(expect.arrayContaining(devices))
    const [, message, options] = send.mock.calls[0]!
    expect(message.notification).toEqual({
      title: 'Ostrzeżenie 1. stopnia: Silny wiatr',
      body: 'Kraków, od teraz do śr. 12:40. IMGW-PIB',
      lang: 'pl',
      navigate: `${config.origin}/pl/place/1`
    })
    // As long as the warning lasts.
    expect(options).toEqual({ ttlSeconds: 20 * 3600, urgency: 'high' })
  })

  it('are all of them for every place, until someone chooses', async () => {
    const jan = await addSignedIn(testDb.db)
    await save(jan.id, null)
    await turnOn(jan)
    await run()
    expect(send.mock.calls[0]![1].notification.body).toMatch(/^Kraków i Mielec, /)
  })

  it('are only of the level chosen, or higher', async () => {
    const jan = await addSignedIn(testDb.db)
    await save(jan.id, { places: [1], warnings: 2 })
    await turnOn(jan)
    await run()
    expect(send).not.toHaveBeenCalled()
    list = [wind({ level: 2 })]
    await run(5)
    list = [wind({ level: 3 })]
    await run(5)
    expect(sent().map(([, title]) => title)).toEqual([
      'Ostrzeżenie 2. stopnia: Silny wiatr',
      'Ostrzeżenie 3. stopnia: Silny wiatr'
    ])
  })

  it('wait for the morning, but for those of level 3', async () => {
    const jan = await addSignedIn(testDb.db)
    await save(jan.id, { places: [1], warnings: 1 })
    await turnOn(jan)
    now = new Date('2026-12-29T21:30:00Z')
    list = [wind({ event: 'Burze' }), wind({ event: 'Upał', to: hours(3) }), wind({ level: 3 })]
    await run()
    expect(sent().map(([, title]) => title)).toEqual(['Ostrzeżenie 3. stopnia: Silny wiatr'])
    now = new Date('2026-12-30T06:00:00Z')
    await run()
    expect(sent().map(([, title]) => title)).toEqual([
      'Ostrzeżenie 3. stopnia: Silny wiatr',
      'Ostrzeżenie 1. stopnia: Burze'
    ])
  })

  it('go once also when two processes send at the same time', async () => {
    const people = await Promise.all(
      Array.from({ length: 6 }, (_, i) =>
        addSignedIn(testDb.db, { name: `P${i}`, email: `p${i}@example.com` })
      )
    )
    for (const person of people) {
      await save(person.id, { places: [1, 2], warnings: 1 })
      await turnOn(person)
    }
    await Promise.all([notifier().run(), notifier().run(), notifier().run()])
    expect(new Set(sent().map(([endpoint]) => endpoint)).size).toBe(6)
    expect(send).toHaveBeenCalledTimes(6)
  })

  it('are written down by one process at a time', async () => {
    const jan = await addSignedIn(testDb.db)
    await turnOn(jan)
    const store = new PushStore(testDb.db)
    const { id } = (await store.of(jan.sessionId))!
    const one = {
      event: 'wind',
      level: 1,
      from: '',
      to: '',
      counties: [] as string[],
      at: '',
      sent: true
    } as const
    const each = Array.from({ length: 20 }, (_, i) => String(i))
    await Promise.all(
      each.map((message) =>
        store.tell(id, (told) => ({ told: [...told, { ...one, id: message }] }))
      )
    )
    const [row] = await testDb.db.select({ told: pushTargets.told }).from(pushTargets)
    expect((row!.told as { id: string }[]).map((told) => told.id).toSorted()).toEqual(
      each.toSorted()
    )
  })

  it('go out again after a failure, which the log counts without an address', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockReturnValue()
    const jan = await addSignedIn(testDb.db)
    await save(jan.id, { places: [1], warnings: 1 })
    await turnOn(jan)
    await turnOn(await addSession(testDb.db, jan.id))
    send.mockRejectedValue(new PushFailedError('fcm.googleapis.com', 'HTTP 500'))
    await run()
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      'Could not send 2 notification(s), will try again: fcm.googleapis.com HTTP 500'
    )
    send.mockReset().mockResolvedValue()
    await run(TICK_MS / 60_000)
    await run(TICK_MS / 60_000)
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('end with an address the browser has given up', async () => {
    const jan = await addSignedIn(testDb.db)
    await save(jan.id, { places: [1], warnings: 1 })
    await turnOn(jan)
    list = [wind(), wind({ event: 'Burze' })]
    send.mockRejectedValue(new PushGoneError())
    await run()
    expect(send).toHaveBeenCalledOnce()
    expect(await testDb.db.select().from(pushTargets)).toEqual([])
  })

  it('are not asked for when there is nobody to tell', async () => {
    await run()
    const jan = await addSignedIn(testDb.db)
    await save(jan.id, { places: [1], warnings: null })
    await turnOn(jan)
    await run()
    expect(weather).not.toHaveBeenCalled()
    await notifier({ state: 'off' } as never).run()
    expect(send).not.toHaveBeenCalled()
  })

  it('do nothing while IMGW does not answer', async () => {
    const jan = await addSignedIn(testDb.db)
    await save(jan.id, { places: [1], warnings: 1 })
    await turnOn(jan)
    list = null
    await run()
    expect(weather).toHaveBeenCalledOnce()
    expect(send).not.toHaveBeenCalled()
  })

  it('reach the others when the data of one person cannot be read', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockReturnValue()
    const jan = await addSignedIn(testDb.db)
    const eva = await addSignedIn(testDb.db, { name: 'Ewa', email: 'ewa@example.com' })
    for (const { id } of [jan, eva]) await save(id, { places: [1], warnings: 1 })
    await turnOn(jan)
    const device = await turnOn(eva)
    await testDb.db
      .update(accountData)
      .set({ notifications: { places: 'all' } })
      .where(eq(accountData.userId, jan.id))
    await run()
    expect(sent().map(([endpoint]) => endpoint)).toEqual([device])
    expect(error).toHaveBeenCalledExactlyOnceWith('Could not read what an account has chosen')
  })
})
