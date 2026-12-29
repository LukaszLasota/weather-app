import { Logger } from '@nestjs/common'
import type { AccountSettings, ForecastDay, PushSettings } from '@weatherhub/shared'
import { randomUUID } from 'node:crypto'
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { addSession, addSignedIn } from '../../test/accounts.js'
import { clearTables, openTestDb, type TestDb } from '../../test/int-db.js'
import { pushConfig, subscribed } from '../../test/push.js'
import { BudgetExhaustedError } from '../budget/budget.service.js'
import { accountData, pushTargets } from '../db/schema.js'
import { PushFailedError, PushGoneError } from './push-errors.js'
import type { PushSender } from './push-sender.js'
import { PushStore } from './push-store.js'
import { TomorrowNotifier, TomorrowQuota } from './tomorrow-notifier.js'

const config = pushConfig()
const KRAKOW = { id: 1, name: 'Kraków', latitude: 50, longitude: 20 }
const ZAKOPANE = { id: 2, name: 'Zakopane', latitude: 49.3, longitude: 19.9 }
const PRAGUE = { id: 3, name: 'Praga', latitude: 50.1, longitude: 14.4 }
const ALL: PushSettings['weather'] = ['frost', 'heat', 'wind', 'rain']

let testDb: TestDb
let now: Date
let quota: TomorrowQuota
/** The lowest temperature of tomorrow, by latitude; the rest of the day is mild. */
let cold: Record<number, number>
/** When the source gave its forecast. */
let fetchedAt: Date
/** The latitude at which the budget allows no forecast. */
let refused: number | null
const send = vi.fn<PushSender>()

const day = (date: string, temperatureMin: number): ForecastDay => ({
  date,
  weatherCode: 3,
  temperatureMax: 8,
  temperatureMin,
  precipitationSum: 0,
  precipitationProbabilityMax: 0,
  sunrise: null,
  sunset: null,
  windSpeedMax: 10,
  windGustsMax: 20,
  uvIndexMax: 1
})
const forecast = (latitude: number, _: number, beforeLoad: () => void) => {
  beforeLoad()
  if (latitude === refused) throw new BudgetExhaustedError(now)
  // Colder still today and the day after: only tomorrow counts.
  const days = [
    day('2026-12-29', -30),
    day('2026-12-30', cold[latitude] ?? 5),
    day('2026-12-31', -30)
  ]
  return Promise.resolve({ daily: days, fetchedAt })
}
const daily = vi.fn(forecast)
/** A process of the API: during a deployment there are two. */
const notifier = (setup = { state: 'on', config } as const) =>
  new TomorrowNotifier(setup, new PushStore(testDb.db), send, { daily }, quota, () => now)
/** Looks at a time of the evening in Poland. */
const runAt = (time: string) => {
  now = new Date(`2026-12-29T${time}:00+01:00`)
  fetchedAt = now
  return notifier().run()
}
const bodies = () => send.mock.calls.map(([, { notification }]) => notification.body)

async function save(
  userId: string,
  settings: PushSettings | null,
  { places = [KRAKOW, ZAKOPANE, PRAGUE], units = null as AccountSettings | null } = {}
) {
  await testDb.db.insert(accountData).values({
    userId,
    version: 1,
    places: places.map(({ id, name, latitude, longitude }) => ({
      id,
      names: { pl: name },
      admin1: null,
      country: null,
      latitude,
      longitude
    })),
    settings: units,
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
/** Someone who asked for all of the weather at two places. */
async function someone(settings: Partial<PushSettings> = {}) {
  const person = await addSignedIn(testDb.db, { email: `${randomUUID()}@example.com` })
  await save(person.id, { places: [1, 2], warnings: null, weather: ALL, ...settings })
  await turnOn(person)
  return person
}

beforeAll(async () => {
  testDb = await openTestDb()
})
afterAll(() => testDb.close())
beforeEach(async () => {
  now = new Date('2026-12-29T17:00:00Z')
  cold = { [ZAKOPANE.latitude]: -11 }
  quota = new TomorrowQuota(undefined, () => now.getTime())
  refused = null
  send.mockReset().mockResolvedValue()
  daily.mockReset().mockImplementation(forecast)
  await clearTables(testDb.db, 'users')
})
afterEach(() => vi.restoreAllMocks())

describe('the weather of tomorrow', () => {
  it('goes once an evening to each device, in one message', async () => {
    const jan = await someone()
    await turnOn(await addSession(testDb.db, jan.id))
    for (const time of ['17:55', '18:00', '18:05', '20:00']) await runAt(time)
    expect(send).toHaveBeenCalledTimes(2)
    const [, message, options] = send.mock.calls[0]!
    expect(message.notification).toEqual({
      title: 'Jutro: mróz',
      body: 'Zakopane: najniżej −11\u00a0°C.',
      lang: 'pl',
      navigate: `${config.origin}/pl/place/2`
    })
    // Until midnight: later it would be wrong.
    expect(options).toEqual({ ttlSeconds: 6 * 3600, urgency: 'normal' })
    // One look at each place, however many devices.
    expect(daily).toHaveBeenCalledTimes(2)
  })

  it('goes out again the next evening', async () => {
    await someone()
    await runAt('18:00')
    now = new Date('2026-12-30T17:00:00Z')
    fetchedAt = now
    await notifier().run()
    expect(bodies()).toEqual([
      'Zakopane: najniżej −11\u00a0°C.',
      'Kraków: najniżej −30\u00a0°C. Zakopane: najniżej −30\u00a0°C.'
    ])
  })

  it('is not looked at before 18:00 nor in the quiet hours', async () => {
    await someone()
    for (const time of ['00:30', '08:00', '17:59', '22:00', '23:30']) await runAt(time)
    expect(daily).not.toHaveBeenCalled()
    await runAt('21:55')
    expect(send).toHaveBeenCalledOnce()
  })

  it('does not go on into the quiet hours', async () => {
    await someone()
    // The forecasts of a look begun at 21:59 take a while.
    daily.mockImplementation((...args) => {
      now = new Date('2026-12-29T22:00:00+01:00')
      return forecast(...args)
    })
    await runAt('21:59')
    expect(daily).toHaveBeenCalled()
    expect(send).not.toHaveBeenCalled()
  })

  it('is one look also when there is nothing to say', async () => {
    cold = {}
    await someone()
    await runAt('18:00')
    cold = { [KRAKOW.latitude]: -5 }
    await runAt('19:00')
    expect(send).not.toHaveBeenCalled()
    expect(daily).toHaveBeenCalledTimes(2)
  })

  it('is only for those who asked, at the places they chose', async () => {
    await someone({ weather: [] })
    await someone({ places: [] })
    await someone({ places: [99] })
    const turnedOnOnly = await addSignedIn(testDb.db)
    await save(turnedOnOnly.id, null)
    await turnOn(turnedOnOnly)
    await runAt('18:00')
    expect(daily).not.toHaveBeenCalled()
    await someone({ places: [1], weather: ALL })
    await runAt('18:05')
    expect(daily.mock.calls.map(([latitude]) => latitude)).toEqual([KRAKOW.latitude])
    expect(send).not.toHaveBeenCalled()
  })

  it('uses the units of the account', async () => {
    const eva = await addSignedIn(testDb.db)
    const units = { temperatureUnit: 'f', windUnit: 'kmh', theme: 'dark' } as const
    await save(eva.id, { places: [2], warnings: 1, weather: ['frost'] }, { units })
    await turnOn(eva)
    await runAt('18:00')
    expect(bodies()).toEqual(['Zakopane: najniżej 12\u00a0°F.'])
  })

  it('is sent once by processes that look at the same time', async () => {
    await someone()
    now = new Date('2026-12-29T17:00:00Z')
    fetchedAt = now
    await Promise.all([notifier().run(), notifier().run(), notifier().run()])
    expect(send).toHaveBeenCalledOnce()
  })
})

describe('when something does not work', () => {
  const warned = () => vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})

  it('waits for all the places at first, and later goes without some', async () => {
    const warn = warned()
    await someone()
    refused = KRAKOW.latitude
    await runAt('18:00')
    await runAt('18:55')
    expect(send).not.toHaveBeenCalled()
    expect(warn).toHaveBeenLastCalledWith(
      'Tomorrow without 1 of 2 forecast(s): BudgetExhaustedError'
    )
    await runAt('19:00')
    expect(bodies()).toEqual(['Zakopane: najniżej −11\u00a0°C.'])
  })

  it('asks again for a place it knows nothing of while there is nothing to say of the others', async () => {
    warned()
    await someone()
    refused = ZAKOPANE.latitude
    await runAt('18:00')
    await runAt('19:00')
    expect(send).not.toHaveBeenCalled()
    refused = null
    await runAt('19:05')
    await runAt('19:10')
    expect(bodies()).toEqual(['Zakopane: najniżej −11\u00a0°C.'])
  })

  it('asks last for the places that failed the last time', async () => {
    warned()
    const places = [40, 41, 42, 43].map((latitude, i) => ({ ...KRAKOW, id: i + 1, latitude }))
    const jan = await addSignedIn(testDb.db)
    await save(jan.id, { places: [1, 2, 3, 4], warnings: null, weather: ALL }, { places })
    await turnOn(jan)
    cold = { 43: -5 }
    daily.mockImplementation((latitude) => {
      if (latitude < 43) throw new BudgetExhaustedError(now)
      return Promise.resolve({ daily: [day('2026-12-30', cold[latitude]!)], fetchedAt })
    })
    // One notifier, as in a process: it remembers.
    const one = notifier()
    for (const time of ['19:00', '19:05']) {
      now = new Date(`2026-12-29T${time}:00+01:00`)
      fetchedAt = now
      await one.run()
    }
    expect(send).toHaveBeenCalledOnce()
  })

  it('does not take an old forecast for one of tomorrow', async () => {
    warned()
    await someone()
    now = new Date('2026-12-29T18:30:00Z')
    fetchedAt = new Date(now.getTime() - 13 * 3_600_000)
    await notifier().run()
    expect(send).not.toHaveBeenCalled()
    await runAt('19:35')
    expect(send).toHaveBeenCalledOnce()
  })

  it('leaves the source alone after three failures, and asks no more than its share', async () => {
    warned()
    const places = Array.from({ length: 10 }, (_, i) => ({
      ...KRAKOW,
      id: i + 1,
      latitude: 40 + i
    }))
    const jan = await addSignedIn(testDb.db)
    const settings = { places: places.map(({ id }) => id), warnings: null, weather: ALL }
    await save(jan.id, settings, { places })
    await turnOn(jan)
    quota = new TomorrowQuota({ minute: 4, hour: 100, day: 100 }, () => now.getTime())
    await runAt('18:00')
    // Four loaded, then three refused.
    expect(daily).toHaveBeenCalledTimes(7)
    expect(send).not.toHaveBeenCalled()
  })

  it('tries again a message that did not go out', async () => {
    const warn = warned()
    await someone()
    send.mockRejectedValueOnce(new PushFailedError('fcm.googleapis.com', 'HTTP 500'))
    await runAt('18:00')
    expect(warn).toHaveBeenCalledWith(
      'Could not send 1 notification(s), will try again: fcm.googleapis.com HTTP 500'
    )
    await runAt('18:05')
    await runAt('18:10')
    expect(send).toHaveBeenCalledTimes(2)
  })

  it('lets go of an address that is gone', async () => {
    await someone()
    send.mockRejectedValueOnce(new PushGoneError())
    await runAt('18:00')
    expect(await testDb.db.select().from(pushTargets)).toEqual([])
  })

  it('does not look while notifications are off', async () => {
    await someone()
    now = new Date('2026-12-29T17:00:00Z')
    await new TomorrowNotifier(
      { state: 'off' },
      new PushStore(testDb.db),
      send,
      { daily },
      quota,
      () => now
    ).run()
    expect(daily).not.toHaveBeenCalled()
  })
})
