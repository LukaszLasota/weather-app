import { Logger } from '@nestjs/common'
import type { ClimateNormal } from '@weatherhub/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TooManyNewPlacesError } from '../http/new-places-quota.js'
import type { ClimateNormalsStore } from './climate-normals.store.js'
import { type DailyValues, seriesRange } from './normals.js'
import { POWER_FAILURE_PAUSE_MS, PowerNormals } from './power-normals.js'
import { PowerClient, PowerError, powerCell } from './power.client.js'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

/** A POWER answer for the given days (YYYYMMDD keys) with one value per parameter. */
function powerBody(keys: string[], snow = 2) {
  const column = (value: number) => Object.fromEntries(keys.map((k) => [k, value]))
  return {
    properties: {
      parameter: {
        T2M_MAX: column(3.1),
        T2M_MIN: { ...column(-2.4), [keys.at(-1)!]: -999 },
        T2M: column(0.4),
        PRECTOTCORR: column(1.25),
        PRECSNOLAND: column(snow)
      }
    }
  }
}

afterEach(() => vi.restoreAllMocks())

describe('powerCell', () => {
  it('snaps to ½° of latitude and ⅝° of longitude, without -0', () => {
    expect(powerCell(50.06, 19.94)).toEqual({ latitude: 50, longitude: 20 })
    expect(powerCell(54.35, 18.65)).toEqual({ latitude: 54.5, longitude: 18.75 })
    expect(powerCell(52.23, 21.01)).toEqual({ latitude: 52, longitude: 21.25 })
    expect(Object.is(powerCell(-0.1, -0.2).latitude, 0)).toBe(true)
    expect(Object.is(powerCell(-0.1, -0.2).longitude, 0)).toBe(true)
  })
})

describe('PowerClient', () => {
  it('asks for the five daily parameters in UTC and maps them, -999 as missing', async () => {
    const fetchFn = vi.fn<typeof fetch>(() =>
      Promise.resolve(json(powerBody(['20000102', '20000101'])))
    )
    const days = await new PowerClient(fetchFn).daily(
      { latitude: 50, longitude: 20 },
      '2000-01-01',
      '2000-01-02'
    )
    const url = fetchFn.mock.calls[0]![0] as URL
    expect(url.origin + url.pathname).toBe('https://power.larc.nasa.gov/api/temporal/daily/point')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      parameters: 'T2M_MAX,T2M_MIN,T2M,PRECTOTCORR,PRECSNOLAND',
      latitude: '50',
      longitude: '20',
      start: '20000101',
      end: '20000102',
      format: 'JSON',
      'time-standard': 'UTC'
    })
    expect(days).toEqual([
      {
        date: '2000-01-01',
        temperatureMax: 3.1,
        temperatureMin: null,
        temperatureMean: 0.4,
        precipitation: 1.25,
        snowfall: 1.4
      },
      {
        date: '2000-01-02',
        temperatureMax: 3.1,
        temperatureMin: -2.4,
        temperatureMean: 0.4,
        precipitation: 1.25,
        snowfall: 1.4
      }
    ])
  })

  it('estimates snow from precipitation below freezing where POWER has no land snow', async () => {
    const body = powerBody(['20000101', '20000102'])
    const p = body.properties.parameter
    p.PRECSNOLAND = { '20000101': -999, '20000102': -999 }
    p.T2M = { '20000101': -1.5, '20000102': 2 }
    const days = await new PowerClient(
      vi.fn<typeof fetch>(() => Promise.resolve(json(body)))
    ).daily({ latitude: 55.5, longitude: 18.125 }, '2000-01-01', '2000-01-02')
    // 1.25 mm of water at -1.5 °C: 0.88 cm of snow; none at 2 °C.
    expect(days.map((day) => day.snowfall)).toEqual([0.88, 0])
  })

  it('throws a PowerError on an error status, a failed fetch or another shape', async () => {
    const cell = { latitude: 50, longitude: 20 }
    const client = (response: () => Promise<Response>) =>
      new PowerClient(vi.fn<typeof fetch>(response)).daily(cell, '2000-01-01', '2000-01-02')
    await expect(client(() => Promise.resolve(json({}, 429)))).rejects.toMatchObject({
      kind: 'unavailable'
    })
    await expect(client(() => Promise.reject(new Error('reset')))).rejects.toBeInstanceOf(
      PowerError
    )
    await expect(client(() => Promise.resolve(json({ messages: [] })))).rejects.toMatchObject({
      kind: 'bad_response'
    })
  })
})

// Each case works out 30 years of normals, some several times: a second or
// three with coverage, more while the web tests run beside it in the gate.
describe('PowerNormals', { timeout: 20_000 }, () => {
  const DAYS = ['01-01', '06-15']
  let now: number
  let stored: Map<string, ReadonlyMap<string, ClimateNormal>>
  let daily: ReturnType<typeof vi.fn<PowerClient['daily']>>
  let power: PowerNormals

  function series(start: string, end: string): DailyValues[] {
    const out: DailyValues[] = []
    for (let t = Date.parse(start); t <= Date.parse(end); t += 86_400_000)
      out.push({
        date: new Date(t).toISOString().slice(0, 10),
        temperatureMax: 5,
        temperatureMin: -1,
        temperatureMean: 2,
        precipitation: 0,
        snowfall: 0
      })
    return out
  }

  beforeEach(() => {
    now = Date.parse('2026-12-20T10:00:00.000Z')
    stored = new Map()
    daily = vi.fn<PowerClient['daily']>((_cell, start, end) => Promise.resolve(series(start, end)))
    const store = {
      read: (_s: string, cell: { latitude: number; longitude: number }) =>
        Promise.resolve(stored.get(`${cell.latitude}:${cell.longitude}`) ?? null),
      write: (
        _s: string,
        cell: { latitude: number; longitude: number },
        n: Map<string, ClimateNormal>
      ) => {
        stored.set(`${cell.latitude}:${cell.longitude}`, n)
        return Promise.resolve()
      }
    }
    power = new PowerNormals(
      { daily } as unknown as PowerClient,
      store as unknown as ClimateNormalsStore,
      () => now,
      4
    )
    vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
  })

  it('fetches a cell once for all the requests asking at the same time, then reads it', async () => {
    const take = vi.fn()
    const [a, b] = await Promise.all([
      power.normals(50.06, 19.94, DAYS, take),
      power.normals(50.1, 19.9, DAYS, take)
    ])
    expect(a!.cell).toEqual({ latitude: 50, longitude: 20 })
    expect(a!.normals.get('06-15')!.temperatureMax.mean).toBe(5)
    expect(b!.normals).toBe(a!.normals)
    expect(daily).toHaveBeenCalledTimes(1)
    expect(daily).toHaveBeenCalledWith(
      { latitude: 50, longitude: 20 },
      seriesRange().start,
      seriesRange().end
    )
    expect(take).toHaveBeenCalledTimes(1)
    await power.normals(50.06, 19.94, DAYS, take)
    expect(daily).toHaveBeenCalledTimes(1)
  })

  it('gives no stand-in past the client quota, without fetching', async () => {
    const take = () => {
      throw new TooManyNewPlacesError(new Date(now + 60_000))
    }
    expect(await power.normals(50, 20, DAYS, take)).toBeNull()
    expect(daily).not.toHaveBeenCalled()
  })

  it('fetches two cells at a time; a third gets no stand-in meanwhile', async () => {
    const pending: (() => void)[] = []
    daily.mockImplementation(
      (_cell, start, end) =>
        new Promise((resolve) => pending.push(() => resolve(series(start, end))))
    )
    const first = power.normals(50, 20, DAYS, () => {})
    const second = power.normals(52, 21, DAYS, () => {})
    await vi.waitFor(() => expect(daily).toHaveBeenCalledTimes(2))
    expect(await power.normals(54, 18, DAYS, () => {})).toBeNull()
    for (const resolve of pending) resolve()
    expect(await first).not.toBeNull()
    expect(await second).not.toBeNull()
  })

  it('waits a day before asking again for a cell whose data lacks too much', async () => {
    daily.mockImplementation((_cell, start, end) =>
      Promise.resolve(series(start, end).map((day) => ({ ...day, snowfall: null })))
    )
    expect(await power.normals(50, 20, DAYS, () => {})).toBeNull()
    now += 23 * 3_600_000
    expect(await power.normals(50, 20, DAYS, () => {})).toBeNull()
    expect(daily).toHaveBeenCalledTimes(1)
  })

  it('pauses a cell that failed and caps new cells an hour', async () => {
    daily.mockRejectedValueOnce(new PowerError('unavailable'))
    expect(await power.normals(50, 20, DAYS, () => {})).toBeNull()
    expect(await power.normals(50, 20, DAYS, () => {})).toBeNull()
    expect(daily).toHaveBeenCalledTimes(1)
    now += POWER_FAILURE_PAUSE_MS
    expect(await power.normals(50, 20, DAYS, () => {})).not.toBeNull()

    // The hour has room for 4 new cells here, the failed one included.
    for (let i = 1; i < 3; i++) expect(await power.normals(i, 0, DAYS, () => {})).not.toBeNull()
    expect(await power.normals(80, 0, DAYS, () => {})).toBeNull()
    now += 3_600_000
    expect(await power.normals(80, 0, DAYS, () => {})).not.toBeNull()
  })
})
