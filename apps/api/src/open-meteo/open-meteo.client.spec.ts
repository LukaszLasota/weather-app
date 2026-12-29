import { Logger } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fixture } from '../../test/open-meteo-fixtures.js'
import { BudgetExhaustedError, type BudgetService } from '../budget/budget.service.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import { MetricsService } from '../observability/metrics.service.js'
import { ARCHIVE_YEAR_FIELDS, CLIMATE_DAILY_FIELDS } from './mappers.js'
import {
  ARCHIVE_TIMEOUT_MS,
  CLIMATE_CEILINGS,
  MAX_CONCURRENT_CALLS,
  MAX_WAIT_MS,
  OpenMeteoClient,
  PlaceNotFoundError,
  UPSTREAM_TIMEOUT_MS,
  UpstreamError,
  dailyCallCost
} from './open-meteo.client.js'

const NOW = new Date('2026-12-17T12:34:56.000Z')
const END_OF_HOUR = new Date('2026-12-17T13:00:00.000Z')

function fakeBudget() {
  return {
    reserve: vi.fn<BudgetService['reserve']>(() => Promise.resolve()),
    record: vi.fn<BudgetService['record']>(() => Promise.resolve()),
    block: vi.fn<BudgetService['block']>(() => Promise.resolve())
  }
}

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  })

let budget: ReturnType<typeof fakeBudget>
let fetchFn: ReturnType<typeof vi.fn<typeof fetch>>
let client: OpenMeteoClient
let metrics: MetricsService

beforeEach(() => {
  budget = fakeBudget()
  fetchFn = vi.fn<typeof fetch>()
  metrics = new MetricsService()
  client = new OpenMeteoClient(budget as unknown as BudgetService, metrics, fetchFn, () => NOW)
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
})

/** The URL of the n-th fetch. */
const urlOf = (n = 0): URL => {
  const input = fetchFn.mock.calls[n]![0]
  if (!(input instanceof URL)) throw new Error('expected the client to pass a URL')
  return input
}

describe('OpenMeteoClient', () => {
  it('asks for current conditions and records the cost from X-RateLimit-Cost', async () => {
    fetchFn.mockResolvedValue(
      json(fixture('current-krakow'), 200, { 'X-RateLimit-Cost': '1.7142857' })
    )
    const result = await client.current(50.1, 19.9)

    expect(result.current.temperature).toBe(1.4)
    expect(result.current.windGusts).toBe(18.4)
    expect(result.location).toMatchObject({ latitude: 50.1, longitude: 19.9 })
    const url = urlOf()
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      latitude: '50.1',
      longitude: '19.9',
      timezone: 'auto',
      // Ten variables keep the call at cost 1 (Open-Meteo counts 10 per unit).
      current:
        'temperature_2m,relative_humidity_2m,apparent_temperature,is_day,precipitation,weather_code,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m',
      forecast_days: '1'
    })
    expect(budget.reserve).toHaveBeenCalledWith(1, NOW, undefined)
    expect(budget.record).toHaveBeenCalledWith(1.7142857, NOW)
    expect(budget.reserve.mock.invocationCallOrder[0]).toBeLessThan(
      fetchFn.mock.invocationCallOrder[0]!
    )
  })

  it('asks for 72 hours of air quality in UTC, as one call', async () => {
    fetchFn.mockResolvedValue(json(fixture('air-krakow'), 200, { 'X-RateLimit-Cost': '1.0' }))
    expect(await client.airQuality(50.1, 19.9)).toHaveLength(72)
    const url = urlOf()
    expect(url.origin + url.pathname).toBe('https://air-quality-api.open-meteo.com/v1/air-quality')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      latitude: '50.1',
      longitude: '19.9',
      hourly: 'european_aqi,pm10,pm2_5,nitrogen_dioxide,ozone',
      forecast_hours: '72',
      timezone: 'GMT'
    })
    expect(budget.reserve).toHaveBeenCalledWith(1, NOW, undefined)
  })

  it('records the estimate when the cost header is missing', async () => {
    fetchFn.mockResolvedValue(json(fixture('forecast-krakow')))
    const result = await client.forecast(50.1, 19.9)

    expect(result.hourly).toHaveLength(48)
    expect(result.daily).toHaveLength(16)
    expect(Object.fromEntries(urlOf().searchParams)).toMatchObject({
      forecast_hours: '48',
      forecast_days: '16',
      timezone: 'auto',
      hourly:
        'temperature_2m,precipitation_probability,precipitation,weather_code,wind_speed_10m,apparent_temperature,relative_humidity_2m,wind_gusts_10m'
    })
    // 18 variables for 16 days: 18 / 10 × 16 / 14.
    expect(budget.reserve).toHaveBeenCalledWith(2.1, NOW, undefined)
    expect(budget.record).toHaveBeenCalledWith(2.1, NOW)
  })

  it.each(['', 'abc', '-1', '1e3', 'Infinity', '150000.5'])(
    'records the estimate for the cost header %j',
    async (header) => {
      fetchFn.mockResolvedValue(
        json(fixture('current-krakow'), 200, { 'X-RateLimit-Cost': header })
      )
      await client.current(50.1, 19.9)
      expect(budget.record).toHaveBeenCalledWith(1, NOW)
    }
  )

  it('searches places with the name and language, and returns [] without results', async () => {
    fetchFn.mockResolvedValue(json(fixture('search-empty')))
    expect(await client.searchPlaces('Zielona Góra & co', 'pl')).toEqual([])
    const url = urlOf()
    expect(url.origin + url.pathname).toBe('https://geocoding-api.open-meteo.com/v1/search')
    expect(Object.fromEntries(url.searchParams)).toEqual({
      name: 'Zielona Góra & co',
      count: '10',
      language: 'pl',
      format: 'json'
    })
    expect(budget.record).toHaveBeenCalledWith(1, NOW)
    expect(metrics.snapshot().upstream).toEqual({ calls: 1, errors: 0, budgetRejections: 0 })
  })

  it('looks a place up by id in the given language', async () => {
    fetchFn.mockResolvedValue(
      json(fixture('get-place-krakow-pl'), 200, { 'X-RateLimit-Cost': '1' })
    )
    const place = await client.getPlace(3094802, 'pl')
    expect(place).toMatchObject({ id: 3094802, name: 'Kraków', admin1: 'Województwo małopolskie' })
    const url = urlOf()
    expect(url.origin + url.pathname).toBe('https://geocoding-api.open-meteo.com/v1/get')
    expect(Object.fromEntries(url.searchParams)).toEqual({ id: '3094802', language: 'pl' })
    expect(budget.reserve).toHaveBeenCalledWith(1, NOW, undefined)
    expect(metrics.snapshot().upstream).toEqual({ calls: 1, errors: 0, budgetRejections: 0 })
  })

  it('turns "Location ID not found" into PlaceNotFoundError, counting the call as answered', async () => {
    fetchFn.mockResolvedValue(json({ error: true, reason: 'Location ID not found.' }, 400))
    await expect(client.getPlace(999999999, 'pl')).rejects.toBeInstanceOf(PlaceNotFoundError)
    expect(budget.record).toHaveBeenCalledWith(1, NOW)
    expect(metrics.snapshot().upstream).toEqual({ calls: 1, errors: 0, budgetRejections: 0 })
  })

  it('keeps another 400 from the place lookup a bad response', async () => {
    fetchFn.mockResolvedValue(json({ error: true, reason: 'Parameter id is invalid' }, 400))
    await expect(client.getPlace(1, 'pl')).rejects.toMatchObject({
      kind: 'bad_response',
      status: 400
    })
    fetchFn.mockResolvedValue(new Response('not json', { status: 400 }))
    await expect(client.getPlace(1, 'pl')).rejects.toBeInstanceOf(UpstreamError)
  })

  it('rejects a place whose id is not the one asked for', async () => {
    fetchFn.mockResolvedValue(json(fixture('get-place-krakow-pl')))
    await expect(client.getPlace(756135, 'pl')).rejects.toMatchObject({ kind: 'bad_response' })
    expect(metrics.snapshot().upstream).toEqual({ calls: 1, errors: 1, budgetRejections: 0 })
  })

  it('does not take another "not found" 400 for an unknown place', async () => {
    fetchFn.mockResolvedValue(json({ error: true, reason: 'Language not found' }, 400))
    await expect(client.getPlace(3094802, 'pl')).rejects.toMatchObject({ kind: 'bad_response' })
  })

  it('treats a 400 from the search as a bad response, never as not found', async () => {
    fetchFn.mockResolvedValue(json({ error: true, reason: 'Location ID not found.' }, 400))
    await expect(client.searchPlaces('kra', 'pl')).rejects.toMatchObject({ kind: 'bad_response' })
  })

  it('counts a call whose body does not fit the shape as an error', async () => {
    fetchFn.mockResolvedValue(json({ foo: 1 }))
    await expect(client.current(50.1, 19.9)).rejects.toMatchObject({ kind: 'bad_response' })
    expect(metrics.snapshot().upstream).toEqual({ calls: 1, errors: 1, budgetRejections: 0 })
  })

  it('blocks calls until the end of the hour on an hourly 429', async () => {
    fetchFn.mockResolvedValue(
      json(
        {
          error: true,
          reason: 'Hourly API request limit exceeded. Please try again in the next hour.'
        },
        429
      )
    )
    const call = client.current(50.1, 19.9)
    await expect(call).rejects.toBeInstanceOf(BudgetExhaustedError)
    await expect(call).rejects.toMatchObject({ retryAt: END_OF_HOUR })
    expect(budget.block).toHaveBeenCalledWith(END_OF_HOUR)
    expect(budget.record).toHaveBeenCalledWith(1, NOW)
    // The call went out: an upstream error, not a budget rejection.
    expect(metrics.snapshot().upstream).toEqual({ calls: 1, errors: 1, budgetRejections: 0 })
  })

  /** The warning line a 429 left, whichever other warnings came around it. */
  const line429 = (): string => {
    const lines = vi.mocked(Logger.prototype).warn.mock.calls.map(([message]) => String(message))
    return lines.find((message) => message.startsWith('Open-Meteo answered 429')) ?? ''
  }

  it.each([
    ['forecast', () => client.current(50.1, 19.9), 'api.open-meteo.com/v1/forecast'],
    [
      'search',
      () => client.searchPlaces('Zielona Góra', 'pl'),
      'geocoding-api.open-meteo.com/v1/search'
    ]
  ])('logs what the source said on a %s 429, without the query', async (_, call, target) => {
    fetchFn.mockResolvedValue(
      json({ error: true, reason: 'Hourly API request limit exceeded.\nTry later.' }, 429, {
        'retry-after': '120'
      })
    )
    await expect(call()).rejects.toBeInstanceOf(BudgetExhaustedError)
    const line = line429()
    expect(line).toContain(`Open-Meteo answered 429 for ${target}: `)
    expect(line).toContain('reason "Hourly API request limit exceeded. Try later."')
    expect(line).toContain('Retry-After "120"')
    expect(line).toMatch(/no calls until \d{4}-\d{2}-\d{2}T/)
    for (const part of ['?', '50.1', 'Zielona', 'latitude']) expect(line).not.toContain(part)
  })

  it('logs a 429 without a reason or Retry-After', async () => {
    fetchFn.mockResolvedValue(new Response('busy', { status: 429 }))
    await expect(client.current(50.1, 19.9)).rejects.toBeInstanceOf(BudgetExhaustedError)
    expect(line429()).toContain('reason none, Retry-After none')
  })

  it('logs a 429 reason as one printable line of at most 200 characters', async () => {
    const reason = `a\u0085b\u202ec\u007f${'x'.repeat(300)}`
    fetchFn.mockResolvedValue(json({ error: true, reason }, 429))
    await expect(client.current(50.1, 19.9)).rejects.toBeInstanceOf(BudgetExhaustedError)
    const quoted = /reason ("[^"]*")/.exec(line429())?.[1] ?? ''
    expect(quoted).toMatch(/^"[\x20-\x7e]+"$/)
    expect(quoted.startsWith('"a\\u0085b\\u202ec\\u007fxxx')).toBe(true)
    expect(JSON.parse(quoted)).toHaveLength(200)
  })

  it('stores the block of a 429 even when recording the cost fails', async () => {
    budget.record.mockRejectedValue(new StorageUnavailableError({ code: 'timeout' }))
    fetchFn.mockResolvedValue(
      json({ error: true, reason: 'Hourly API request limit exceeded' }, 429)
    )
    await expect(client.current(50.1, 19.9)).rejects.toBeInstanceOf(BudgetExhaustedError)
    expect(budget.block).toHaveBeenCalledWith(END_OF_HOUR)
  })

  it.each([
    [500, 'unavailable'],
    [503, 'unavailable'],
    [400, 'bad_response'],
    [404, 'bad_response']
  ])('turns HTTP %i into UpstreamError(%s) and records the estimate', async (status, kind) => {
    fetchFn.mockResolvedValue(json({ error: true, reason: 'x' }, status))
    const call = client.forecast(50.1, 19.9)
    await expect(call).rejects.toBeInstanceOf(UpstreamError)
    await expect(call).rejects.toMatchObject({ kind, status })
    expect(budget.record).toHaveBeenCalledWith(2.1, NOW)
  })

  it('turns a network error into UpstreamError(unavailable) and records the estimate', async () => {
    fetchFn.mockRejectedValue(new TypeError('fetch failed'))
    await expect(client.current(50.1, 19.9)).rejects.toMatchObject({ kind: 'unavailable' })
    expect(budget.record).toHaveBeenCalledWith(1, NOW)
    expect(metrics.snapshot().upstream).toEqual({ calls: 1, errors: 1, budgetRejections: 0 })
  })

  it('gives up after 5 s on a source that never answers', async () => {
    vi.useFakeTimers()
    fetchFn.mockImplementation(
      (_url, init) =>
        new Promise((_, reject) => {
          init!.signal!.addEventListener('abort', () => reject(new Error('aborted')))
        })
    )
    const call = client.current(50.1, 19.9)
    const outcome = call.catch((err: unknown) => err)
    await vi.advanceTimersByTimeAsync(UPSTREAM_TIMEOUT_MS - 1)
    expect(budget.record).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(await outcome).toMatchObject({ name: 'UpstreamError', kind: 'unavailable' })
    expect(budget.record).toHaveBeenCalledWith(1, NOW)
  })

  /** A response whose body sends nothing until the call's signal aborts. */
  function stalledBody(status: number, headers: Record<string, string>) {
    fetchFn.mockImplementation((_url, init) => {
      const body = new ReadableStream({
        start(controller) {
          init!.signal!.addEventListener('abort', () => controller.error(new Error('aborted')))
        }
      })
      return Promise.resolve(new Response(body, { status, headers }))
    })
  }

  it('gives up after 5 s on a body that stalls after the headers', async () => {
    vi.useFakeTimers()
    stalledBody(200, { 'X-RateLimit-Cost': '1.6' })
    const outcome = client.forecast(50.1, 19.9).catch((err: unknown) => err)
    await vi.advanceTimersByTimeAsync(UPSTREAM_TIMEOUT_MS - 1)
    expect(vi.getTimerCount()).toBe(1)
    await vi.advanceTimersByTimeAsync(1)
    expect(await outcome).toMatchObject({
      name: 'UpstreamError',
      kind: 'unavailable',
      status: undefined
    })
    expect(budget.record.mock.calls).toEqual([[1.6, NOW]])
    expect(vi.getTimerCount()).toBe(0)
  })

  it('counts a place lookup whose 400 body stalls as the source being slow', async () => {
    vi.useFakeTimers()
    stalledBody(400, {})
    const outcome = client.getPlace(3094802, 'pl').catch((err: unknown) => err)
    await vi.advanceTimersByTimeAsync(UPSTREAM_TIMEOUT_MS)
    expect(await outcome).toMatchObject({ name: 'UpstreamError', kind: 'unavailable' })
  })

  it('blocks for an hour on a 429 whose body stalls', async () => {
    vi.useFakeTimers()
    stalledBody(429, {})
    const outcome = client.current(50.1, 19.9).catch((err: unknown) => err)
    await vi.advanceTimersByTimeAsync(UPSTREAM_TIMEOUT_MS)
    const oneHourLater = new Date(NOW.getTime() + 3_600_000)
    expect(await outcome).toMatchObject({ name: 'BudgetExhaustedError', retryAt: oneHourLater })
    expect(budget.block).toHaveBeenCalledWith(oneHourLater)
    expect(vi.getTimerCount()).toBe(0)
  })

  it.each([
    ['not JSON', new Response('<html>', { status: 200 })],
    ['JSON of another shape', json({ hello: 'world' })]
  ])('turns a 200 with a body that is %s into UpstreamError(bad_response)', async (_name, res) => {
    fetchFn.mockResolvedValue(res)
    await expect(client.current(50.1, 19.9)).rejects.toMatchObject({ kind: 'bad_response' })
    expect(budget.record).toHaveBeenCalledWith(1, NOW)
  })

  it('does not call the source when the budget says no', async () => {
    budget.reserve.mockRejectedValue(new BudgetExhaustedError(END_OF_HOUR))
    await expect(client.current(50.1, 19.9)).rejects.toBeInstanceOf(BudgetExhaustedError)
    expect(fetchFn).not.toHaveBeenCalled()
    expect(budget.record).not.toHaveBeenCalled()
    expect(metrics.snapshot().upstream).toEqual({ calls: 0, errors: 0, budgetRejections: 1 })
  })

  it('does not count a call the database stopped before it went out', async () => {
    budget.reserve.mockRejectedValue(new StorageUnavailableError({ code: 'timeout' }))
    await expect(client.current(50.1, 19.9)).rejects.toBeInstanceOf(StorageUnavailableError)
    expect(metrics.snapshot().upstream).toEqual({ calls: 0, errors: 0, budgetRejections: 0 })
  })

  describe('when the database fails to record', () => {
    const storageDown = () => new StorageUnavailableError({ code: 'ECONNREFUSED' })

    it('returns the data, then makes no call until the cost is recorded', async () => {
      fetchFn.mockImplementation(() =>
        Promise.resolve(json(fixture('current-krakow'), 200, { 'X-RateLimit-Cost': '1.5' }))
      )
      budget.record.mockRejectedValueOnce(storageDown())
      expect((await client.current(50.1, 19.9)).current.temperature).toBe(1.4)
      expect(fetchFn).toHaveBeenCalledTimes(1)

      // The database is still down: the debt cannot be paid, no call goes out.
      budget.record.mockRejectedValueOnce(storageDown())
      await expect(client.current(50.1, 19.9)).rejects.toBeInstanceOf(StorageUnavailableError)
      expect(fetchFn).toHaveBeenCalledTimes(1)
      expect(budget.reserve).toHaveBeenCalledTimes(1)

      // Back up: the debt is paid first, then the call goes out and is recorded.
      budget.record.mockClear()
      await client.current(50.1, 19.9)
      expect(budget.record.mock.calls).toEqual([
        [1.5, NOW],
        [1.5, NOW]
      ])
      expect(fetchFn).toHaveBeenCalledTimes(2)

      // Paid: the next call records only its own cost.
      budget.record.mockClear()
      await client.current(50.1, 19.9)
      expect(budget.record.mock.calls).toEqual([[1.5, NOW]])
    })

    it('pays debts that calls in flight add while a payment runs, before any new call', async () => {
      const ok = () => Promise.resolve(json(fixture('current-krakow')))
      const pending: Array<() => void> = []
      const held = () =>
        new Promise<Response>((resolve) =>
          pending.push(() => resolve(json(fixture('current-krakow'))))
        )
      fetchFn.mockImplementationOnce(held).mockImplementationOnce(held).mockImplementation(ok)
      const tick = () => new Promise((resolve) => setTimeout(resolve, 0))

      // A and B are out at the source.
      const a = client.current(50.1, 19.9)
      const b = client.current(50.1, 19.9)
      await tick()
      expect(fetchFn).toHaveBeenCalledTimes(2)

      // A comes back but its cost is not recorded: a debt of 1.
      budget.record.mockRejectedValueOnce(storageDown())
      pending[0]!()
      await a

      // C starts paying that debt; the payment hangs for now.
      let finishPayment!: () => void
      budget.record.mockImplementationOnce(
        () => new Promise<void>((resolve) => (finishPayment = resolve))
      )
      const c = client.current(50.1, 19.9)
      await tick()

      // Meanwhile B comes back and fails to record too: the debt grows.
      budget.record.mockRejectedValueOnce(storageDown())
      pending[1]!()
      await b

      finishPayment()
      await c
      // A's failed write, C pays 1, B's failed write, C pays B's 1, C's own call.
      expect(budget.record.mock.calls.map(([cost]) => cost)).toEqual([1, 1, 1, 1, 1])
      expect(fetchFn).toHaveBeenCalledTimes(3)
      expect(fetchFn.mock.invocationCallOrder[2]).toBeGreaterThan(
        budget.record.mock.invocationCallOrder[3]!
      )
    })

    it('lets parallel calls wait for one attempt to pay the debt', async () => {
      fetchFn.mockImplementation(() => Promise.resolve(json(fixture('current-krakow'))))
      budget.record.mockRejectedValueOnce(storageDown())
      await client.current(50.1, 19.9)

      budget.record.mockClear()
      budget.record.mockRejectedValueOnce(storageDown())
      const results = await Promise.allSettled([
        client.current(50.1, 19.9),
        client.current(50.1, 19.9),
        client.current(50.1, 19.9)
      ])
      expect(results.map((r) => r.status)).toEqual(['rejected', 'rejected', 'rejected'])
      expect(budget.record).toHaveBeenCalledTimes(1)
      expect(fetchFn).toHaveBeenCalledTimes(1)
    })

    it('keeps an unstored 429 block and makes no call until it is stored', async () => {
      fetchFn.mockResolvedValueOnce(
        json({ error: true, reason: 'Daily API request limit exceeded' }, 429)
      )
      budget.block.mockRejectedValueOnce(storageDown())
      await expect(client.current(50.1, 19.9)).rejects.toBeInstanceOf(BudgetExhaustedError)

      const midnight = new Date('2026-12-18T00:00:00.000Z')
      budget.block.mockRejectedValueOnce(storageDown())
      await expect(client.current(50.1, 19.9)).rejects.toBeInstanceOf(StorageUnavailableError)
      expect(fetchFn).toHaveBeenCalledTimes(1)

      // Stored at last; the budget (reserve) then refuses calls until midnight.
      budget.reserve.mockRejectedValueOnce(new BudgetExhaustedError(midnight))
      await expect(client.current(50.1, 19.9)).rejects.toBeInstanceOf(BudgetExhaustedError)
      expect(budget.block.mock.calls.map(([until]) => until)).toEqual([
        midnight,
        midnight,
        midnight
      ])
      expect(fetchFn).toHaveBeenCalledTimes(1)
    })
  })
})

/** A daily climate response of `days` days from `start`. */
function climateBody(start: string, days: number) {
  const time = Array.from({ length: days }, (_, i) =>
    new Date(Date.parse(start) + i * 86_400_000).toISOString().slice(0, 10)
  )
  const column = (value: number | null) => time.map(() => value)
  return {
    timezone: 'Europe/Warsaw',
    utc_offset_seconds: 3600,
    elevation: 240,
    daily: {
      time,
      temperature_2m_max: column(3.5),
      temperature_2m_min: column(-2),
      temperature_2m_mean: column(0.6),
      precipitation_sum: column(1.2),
      snowfall_sum: column(null)
    }
  }
}

describe('OpenMeteoClient with many calls at once', () => {
  /**
   * Open-Meteo's rule for the free API: at most 5 requests of one address in
   * progress or waiting, a 429 for the next one.
   */
  function sourceWithItsLimit() {
    let inFlight = 0
    fetchFn.mockImplementation(async () => {
      if (inFlight >= 5) return json({ error: true, reason: 'Too many concurrent requests' }, 429)
      inFlight++
      await new Promise((resolve) => setTimeout(resolve, 1))
      inFlight--
      return json(fixture('forecast-krakow'), 200, { 'X-RateLimit-Cost': '1.6' })
    })
  }

  /** Calls the source never answers, until their time limit. */
  function silentSource() {
    fetchFn.mockImplementation(
      (_url, init) =>
        new Promise((_, reject) => {
          init!.signal!.addEventListener('abort', () => reject(new Error('aborted')))
        })
    )
  }

  // Production, 2026-12-22: a start page with several saved places sent more
  // than 5 calls at once, and the 429 stopped every call for an hour.
  it('stays under the limit of the source, and answers them all', async () => {
    sourceWithItsLimit()
    const forecasts = await Promise.all(
      Array.from({ length: 20 }, (_, i) => client.forecast(40 + i, 20))
    )
    expect(forecasts).toHaveLength(20)
    expect(fetchFn).toHaveBeenCalledTimes(20)
    expect(budget.block).not.toHaveBeenCalled()
  })

  it('counts each server of the source on its own', async () => {
    vi.useFakeTimers()
    silentSource()
    const calls = Array.from({ length: MAX_CONCURRENT_CALLS + 1 }, () => client.current(50.1, 19.9))
    const search = client.searchPlaces('kraków', 'pl')
    const outcomes = Promise.allSettled([...calls, search])
    await vi.advanceTimersByTimeAsync(0)
    const hosts = fetchFn.mock.calls.map((_, n) => urlOf(n).host)
    expect(hosts.filter((h) => h === 'api.open-meteo.com')).toHaveLength(MAX_CONCURRENT_CALLS)
    expect(hosts.filter((h) => h === 'geocoding-api.open-meteo.com')).toHaveLength(1)
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS + UPSTREAM_TIMEOUT_MS)
    await outcomes
  })

  it('fails a call that waited 3 s for its turn as unavailable, unsent and without cost', async () => {
    vi.useFakeTimers()
    silentSource()
    const running = Array.from({ length: MAX_CONCURRENT_CALLS }, () => client.current(50.1, 19.9))
    const ran = Promise.allSettled(running)
    const waiting = client.current(52.2, 21).catch((err: unknown) => err)
    await vi.advanceTimersByTimeAsync(MAX_WAIT_MS)
    expect(await waiting).toMatchObject({ name: 'UpstreamError', kind: 'unavailable' })
    await vi.advanceTimersByTimeAsync(UPSTREAM_TIMEOUT_MS)
    await ran
    expect(fetchFn).toHaveBeenCalledTimes(MAX_CONCURRENT_CALLS)
    expect(budget.record).toHaveBeenCalledTimes(MAX_CONCURRENT_CALLS)
    expect(metrics.snapshot().upstream.calls).toBe(MAX_CONCURRENT_CALLS)
  })

  it('gives a call that waited its full time limit', async () => {
    vi.useFakeTimers()
    silentSource()
    const ran = Promise.allSettled(
      Array.from({ length: MAX_CONCURRENT_CALLS }, () => client.searchPlaces('kraków', 'pl'))
    )
    await vi.advanceTimersByTimeAsync(UPSTREAM_TIMEOUT_MS - 1000)
    const waited = vi.fn()
    client.searchPlaces('warszawa', 'pl').catch(waited)
    // Its turn comes after 1 s, when the running ones give up.
    await vi.advanceTimersByTimeAsync(1000)
    await ran
    expect(fetchFn).toHaveBeenCalledTimes(MAX_CONCURRENT_CALLS + 1)
    await vi.advanceTimersByTimeAsync(UPSTREAM_TIMEOUT_MS - 1)
    expect(waited).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(waited).toHaveBeenCalledTimes(1)
  })

  it('stops the calls still waiting when a running one gets a 429', async () => {
    // As the real budget: once blocked, nothing more goes out.
    budget.block.mockImplementation((until) => {
      budget.reserve.mockRejectedValue(new BudgetExhaustedError(until))
      return Promise.resolve()
    })
    fetchFn.mockImplementation(() =>
      Promise.resolve(json({ error: true, reason: 'Hourly API request limit exceeded' }, 429))
    )
    const outcomes = await Promise.allSettled(
      Array.from({ length: 10 }, (_, i) => client.current(40 + i, 20))
    )
    expect(outcomes.every((o) => o.status === 'rejected')).toBe(true)
    expect(fetchFn.mock.calls.length).toBeLessThanOrEqual(MAX_CONCURRENT_CALLS)
  })
})

describe('OpenMeteoClient climate calls', () => {
  it('dailyCallCost follows the source weight, at least 1', () => {
    expect(dailyCallCost(91, 5)).toBe(3.25)
    expect(dailyCallCost(1833, 5)).toBe(65.47)
    expect(dailyCallCost(14, 5)).toBe(1)
    expect(dailyCallCost(1, 5)).toBe(1)
    expect(dailyCallCost(28, 15)).toBe(3)
  })

  it('asks the archive for ERA5 days, under the climate ceiling and a longer timeout', async () => {
    fetchFn.mockResolvedValue(
      json(climateBody('1990-12-25', 2199), 200, { 'X-RateLimit-Cost': '78.5' })
    )
    const series = await client.archiveDaily(50, 20, '1990-12-25', '1996-12-31')
    expect(series).toHaveLength(2199)
    expect(series[0]).toEqual({
      date: '1990-12-25',
      temperatureMax: 3.5,
      temperatureMin: -2,
      temperatureMean: 0.6,
      precipitation: 1.2,
      snowfall: null
    })
    const url = urlOf()
    expect(url.origin + url.pathname).toBe('https://archive-api.open-meteo.com/v1/archive')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({
      latitude: '50',
      longitude: '20',
      start_date: '1990-12-25',
      end_date: '1996-12-31',
      daily: CLIMATE_DAILY_FIELDS,
      models: 'era5'
    })
    expect(budget.reserve).toHaveBeenCalledWith(dailyCallCost(2199, 5), NOW, CLIMATE_CEILINGS)
    expect(budget.record).toHaveBeenCalledWith(78.5, NOW)
  })

  it('asks for fewer columns when told so, and refuses an answer without one of those asked for', async () => {
    const body = climateBody('2000-01-01', 1827)
    const daily: Partial<typeof body.daily> = { ...body.daily }
    delete daily.snowfall_sum
    fetchFn.mockImplementation(() => Promise.resolve(json({ ...body, daily })))
    const series = await client.archiveDaily(
      50,
      20,
      '2000-01-01',
      '2004-12-31',
      ARCHIVE_YEAR_FIELDS
    )
    expect(series[0]).toMatchObject({ temperatureMean: 0.6, precipitation: 1.2, snowfall: null })
    expect(urlOf().searchParams.get('daily')).toBe(ARCHIVE_YEAR_FIELDS)
    expect(budget.reserve).toHaveBeenCalledWith(dailyCallCost(1827, 4), NOW, CLIMATE_CEILINGS)

    await expect(client.archiveDaily(50, 20, '2000-01-01', '2004-12-31')).rejects.toMatchObject({
      kind: 'bad_response'
    })
  })

  it('waits ARCHIVE_TIMEOUT_MS for the archive', async () => {
    vi.useFakeTimers()
    fetchFn.mockImplementation(
      (_url, init) =>
        new Promise((_, reject) => {
          init!.signal!.addEventListener('abort', () => reject(new Error('aborted')))
        })
    )
    const outcome = client.archiveDaily(50, 20, '2000-01-01', '2000-01-14').catch((e: unknown) => e)
    await vi.advanceTimersByTimeAsync(ARCHIVE_TIMEOUT_MS - 1)
    expect(budget.record).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1)
    expect(await outcome).toMatchObject({ name: 'UpstreamError', kind: 'unavailable' })
  })

  it('refuses an archive answer with other days than asked for', async () => {
    fetchFn.mockResolvedValue(json(climateBody('2000-01-02', 14)))
    await expect(client.archiveDaily(50, 20, '2000-01-01', '2000-01-14')).rejects.toMatchObject({
      name: 'UpstreamError',
      kind: 'bad_response'
    })
    fetchFn.mockResolvedValue(json(climateBody('2000-01-01', 13)))
    await expect(client.archiveDaily(50, 20, '2000-01-01', '2000-01-14')).rejects.toMatchObject({
      kind: 'bad_response'
    })
  })

  it('asks the forecast for the recent days with their location', async () => {
    fetchFn.mockResolvedValue(json(climateBody('2026-11-20', 38)))
    const recent = await client.recentDaily(50.1, 19.9)
    expect(recent.days).toHaveLength(38)
    expect(recent.location).toEqual({
      latitude: 50.1,
      longitude: 19.9,
      elevation: 240,
      timezone: 'Europe/Warsaw',
      utcOffsetSeconds: 3600
    })
    expect(Object.fromEntries(urlOf().searchParams)).toMatchObject({
      daily: CLIMATE_DAILY_FIELDS,
      past_days: '30',
      forecast_days: '8',
      timezone: 'auto'
    })
    expect(budget.reserve).toHaveBeenCalledWith(2, NOW, undefined)
  })
})
