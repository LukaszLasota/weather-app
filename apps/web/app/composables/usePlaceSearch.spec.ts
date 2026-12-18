import type { Place, PlaceSearchResponse } from '@weatherhub/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { ApiFailure, apiGet } from '../utils/api'
import { usePlaceSearch } from './usePlaceSearch'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

const place = (id: number, name: string): Place => ({
  id,
  name,
  latitude: 50,
  longitude: 20,
  country: 'Polska',
  countryCode: 'PL',
  admin1: null,
  admin2: null,
  timezone: 'Europe/Warsaw',
  population: null
})

/** A pending apiGet call the test settles by hand. */
interface Call {
  path: string
  query: Record<string, string | number>
  signal: AbortSignal | undefined
  resolve: (body: PlaceSearchResponse) => void
  reject: (error: unknown) => void
}

let calls: Call[]

beforeEach(() => {
  vi.useFakeTimers()
  calls = []
  vi.mocked(apiGet).mockImplementation(
    (path, query, signal) =>
      new Promise((resolve, reject) => {
        calls.push({ path, query, signal, resolve: resolve as Call['resolve'], reject })
      })
  )
})

afterEach(() => {
  vi.useRealTimers()
  vi.mocked(apiGet).mockReset()
})

function setup(initial = '') {
  const query = ref(initial)
  const locale = ref<'pl' | 'en'>('pl')
  const scope = effectScope()
  const search = scope.run(() => usePlaceSearch(query, locale))!
  return { query, locale, ...search, stop: () => scope.stop() }
}

describe('usePlaceSearch', () => {
  it('sends one query for fast typing, 300 ms after the last key', async () => {
    const s = setup()
    s.query.value = 'kr'
    await vi.advanceTimersByTimeAsync(100)
    s.query.value = 'kra'
    await vi.advanceTimersByTimeAsync(100)
    s.query.value = 'krak'
    await vi.advanceTimersByTimeAsync(299)
    expect(calls).toHaveLength(0)
    await vi.advanceTimersByTimeAsync(1)
    expect(calls).toHaveLength(1)
    expect(calls[0]!.path).toBe('/api/places/search')
    expect(calls[0]!.query).toEqual({ q: 'krak', lang: 'pl' })
    expect(s.status.value).toBe('loading')

    calls[0]!.resolve({ results: [place(1, 'Kraków')] })
    await nextTick()
    await Promise.resolve()
    expect(s.status.value).toBe('done')
    expect(s.results.value.map((p) => p.name)).toEqual(['Kraków'])
    s.stop()
  })

  it('never lets an older answer replace a newer one', async () => {
    const s = setup()
    s.query.value = 'kra'
    await vi.advanceTimersByTimeAsync(300)
    s.query.value = 'krak'
    await vi.advanceTimersByTimeAsync(300)
    expect(calls).toHaveLength(2)
    expect(calls[0]!.signal!.aborted).toBe(true)

    calls[1]!.resolve({ results: [place(1, 'Kraków')] })
    await vi.advanceTimersByTimeAsync(0)
    calls[0]!.resolve({ results: [place(2, 'Kraśnik'), place(3, 'Krasnystaw')] })
    await vi.advanceTimersByTimeAsync(0)
    expect(s.results.value.map((p) => p.name)).toEqual(['Kraków'])
    expect(s.status.value).toBe('done')
    s.stop()
  })

  it('stays idle below 3 letters or digits, without a query', async () => {
    const s = setup()
    for (const q of ['k', 'kr', ' k r ', '--', 'kr.', '\u200Bkr', 'kr\u0007ak', 'k'.repeat(101)]) {
      s.query.value = q
      await vi.advanceTimersByTimeAsync(400)
      expect(s.status.value).toBe('idle')
    }
    expect(calls).toHaveLength(0)
    s.stop()
  })

  it('clears the results and cancels a pending query when the text gets too short', async () => {
    const s = setup()
    s.query.value = 'krak'
    await vi.advanceTimersByTimeAsync(300)
    calls[0]!.resolve({ results: [place(1, 'Kraków')] })
    await vi.advanceTimersByTimeAsync(0)
    s.query.value = 'kraj'
    await vi.advanceTimersByTimeAsync(300)
    s.query.value = 'k'
    await vi.advanceTimersByTimeAsync(0)
    expect(calls[1]!.signal!.aborted).toBe(true)
    expect(s.status.value).toBe('idle')
    expect(s.results.value).toEqual([])
    s.stop()
  })

  it('reports a 429 with its Retry-After', async () => {
    const s = setup()
    s.query.value = 'lizb'
    await vi.advanceTimersByTimeAsync(300)
    calls[0]!.reject(new ApiFailure('rate_limited', 30))
    await vi.advanceTimersByTimeAsync(0)
    expect(s.status.value).toBe('error')
    expect(s.failure.value?.kind).toBe('rate_limited')
    expect(s.failure.value?.retryAfterSeconds).toBe(30)
    expect(s.results.value).toEqual([])
  })

  it('is loading from the first key, before the request', async () => {
    const s = setup()
    s.query.value = 'kra'
    await vi.advanceTimersByTimeAsync(300)
    calls[0]!.resolve({ results: [place(1, 'Kraków')] })
    await vi.advanceTimersByTimeAsync(0)
    expect(s.status.value).toBe('done')
    s.query.value = 'krak'
    await nextTick()
    expect(s.status.value).toBe('loading')
    expect(calls).toHaveLength(1)
    s.stop()
  })

  it('treats an answer without a result list as a failure', async () => {
    const s = setup()
    s.query.value = 'lizb'
    await vi.advanceTimersByTimeAsync(300)
    calls[0]!.resolve('<!doctype html>' as unknown as PlaceSearchResponse)
    await vi.advanceTimersByTimeAsync(0)
    expect(s.status.value).toBe('error')
    expect(s.failure.value?.kind).toBe('unknown')
    expect(s.results.value).toEqual([])
    s.stop()
  })

  it('turns other errors into an unknown failure', async () => {
    const s = setup()
    s.query.value = 'lizb'
    await vi.advanceTimersByTimeAsync(300)
    calls[0]!.reject(new TypeError('boom'))
    await vi.advanceTimersByTimeAsync(0)
    expect(s.failure.value?.kind).toBe('unknown')
    s.stop()
  })

  it('searches again in the new language', async () => {
    const s = setup('krak')
    await vi.advanceTimersByTimeAsync(300)
    expect(calls).toHaveLength(1)
    s.locale.value = 'en'
    await vi.advanceTimersByTimeAsync(300)
    expect(calls).toHaveLength(2)
    expect(calls[1]!.query).toEqual({ q: 'krak', lang: 'en' })
    s.stop()
  })

  it('cancels its timer and query when its scope ends', async () => {
    const s = setup()
    s.query.value = 'krak'
    await vi.advanceTimersByTimeAsync(300)
    s.query.value = 'kraj'
    s.stop()
    await vi.advanceTimersByTimeAsync(300)
    expect(calls).toHaveLength(1)
    expect(calls[0]!.signal!.aborted).toBe(true)
  })
})
