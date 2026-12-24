import { describe, expect, it } from 'vitest'
import {
  NewPlacesQuota,
  SearchQuota,
  TooManyNewPlacesError,
  onceForRequest
} from './new-places-quota.js'
import { MAX_TRACKED_CLIENTS } from './window-quota.js'

const T0 = Date.parse('2026-12-17T12:00:00.000Z')
const MIDNIGHT = new Date('2026-12-18T00:00:00.000Z')

function quota(limits?: { minute: number; hour: number; day: number }) {
  let now = T0
  const q = new NewPlacesQuota(limits, () => now)
  return {
    q,
    at: (ms: number) => {
      now = T0 + ms
    }
  }
}

function retryAtOf(fn: () => void): Date {
  try {
    fn()
  } catch (err) {
    expect(err).toBeInstanceOf(TooManyNewPlacesError)
    return (err as TooManyNewPlacesError).retryAt
  }
  throw new Error('expected TooManyNewPlacesError')
}

describe('NewPlacesQuota', () => {
  it('allows 10 fetches a minute per client, then refuses until the minute ends', () => {
    const { q, at } = quota()
    for (let i = 0; i < 10; i++) q.take('a')
    at(30_000)
    expect(retryAtOf(() => q.take('a'))).toEqual(new Date(T0 + 60_000))
    q.take('b')
    at(60_000)
    q.take('a')
  })

  it('refuses the 101st fetch in an hour until the hour window ends', () => {
    const { q, at } = quota()
    // 10 a minute, 10 minutes apart: the minute limit never trips.
    for (let i = 0; i < 100; i++) {
      at(Math.floor(i / 10) * 360_000)
      q.take('a')
    }
    at(3_300_000)
    expect(retryAtOf(() => q.take('a'))).toEqual(new Date(T0 + 3_600_000))
    at(3_600_000)
    q.take('a')
  })

  it('allows 300 fetches a UTC day by default, then refuses until midnight', () => {
    const { q, at } = quota()
    // 100 an hour, 10 a minute: only the day limit trips.
    for (let i = 0; i < 300; i++) {
      at(Math.floor(i / 100) * 3_600_000 + Math.floor((i % 100) / 10) * 60_000)
      q.take('a')
    }
    at(3 * 3_600_000)
    expect(retryAtOf(() => q.take('a'))).toEqual(MIDNIGHT)
    at(MIDNIGHT.getTime() - T0)
    q.take('a')
  })

  it('counts in UTC windows, like the call budget', () => {
    const { q, at } = quota()
    at(50_000)
    for (let i = 0; i < 10; i++) q.take('a')
    expect(retryAtOf(() => q.take('a'))).toEqual(new Date(T0 + 60_000))
    // The next UTC minute, only 10 s after the first fetch.
    at(60_000)
    q.take('a')
  })

  it('reports the window that ends last when several are full', () => {
    const { q } = quota({ minute: 2, hour: 2, day: 10 })
    q.take('a')
    q.take('a')
    expect(retryAtOf(() => q.take('a'))).toEqual(new Date(T0 + 3_600_000))
  })

  it('does not count a refused fetch', () => {
    const { q, at } = quota({ minute: 1, hour: 2, day: 10 })
    q.take('a')
    retryAtOf(() => q.take('a'))
    retryAtOf(() => q.take('a'))
    at(60_000)
    q.take('a')
  })

  it('forgets clients from an earlier UTC day', () => {
    const { q, at } = quota()
    q.take('a')
    q.take('b')
    expect(q.size).toBe(2)
    at(86_400_000)
    q.take('c')
    expect(q.size).toBe(1)
  })

  it('counts clients past the cap together, without locking anyone out', () => {
    const { q } = quota()
    for (let i = 0; i < MAX_TRACKED_CLIENTS; i++) q.take(`10.0.${Math.floor(i / 256)}.${i % 256}`)
    // Newcomers share one entry with the normal limits...
    for (let i = 0; i < 10; i++) q.take(`192.0.2.${i}`)
    expect(retryAtOf(() => q.take('192.0.2.99'))).toEqual(new Date(T0 + 60_000))
    expect(q.size).toBe(MAX_TRACKED_CLIENTS + 1)
    // ...while known clients keep their own.
    q.take('10.0.0.0')
  })

  it('applies no day limit to the shared entry', () => {
    const { q, at } = quota()
    for (let i = 0; i < MAX_TRACKED_CLIENTS; i++) q.take(`10.0.${Math.floor(i / 256)}.${i % 256}`)
    // 100 an hour for 4 hours: past 300 a day, yet newcomers still get through.
    for (let i = 0; i < 400; i++) {
      at(Math.floor(i / 100) * 3_600_000 + Math.floor((i % 100) / 10) * 60_000)
      q.take(`192.0.2.${i % 250}`)
    }
  })

  it('makes room at the cap as soon as a new UTC day starts', () => {
    const { q, at } = quota()
    for (let i = 0; i < MAX_TRACKED_CLIENTS; i++) q.take(`10.0.${Math.floor(i / 256)}.${i % 256}`)
    at(MIDNIGHT.getTime() - T0)
    q.take('192.0.2.1')
    expect(q.size).toBe(1)
  })
})

describe('onceForRequest', () => {
  it('runs the function once', () => {
    let calls = 0
    const take = onceForRequest(() => {
      calls++
    })
    take()
    take()
    expect(calls).toBe(1)
  })

  it('repeats the same exception on every call', () => {
    const error = new TooManyNewPlacesError(new Date(T0))
    let calls = 0
    const take = onceForRequest(() => {
      calls++
      throw error
    })
    expect(take).toThrow(error)
    expect(take).toThrow(error)
    expect(calls).toBe(1)
  })
})

describe('SearchQuota', () => {
  it('allows 60 searches a minute, 300 an hour and 600 a day by default', () => {
    let now = T0
    const q = new SearchQuota(undefined, () => now)
    for (let i = 0; i < 60; i++) q.take('a')
    expect(retryAtOf(() => q.take('a'))).toEqual(new Date(T0 + 60_000))
    for (let m = 1; m < 5; m++) {
      now = T0 + m * 60_000
      for (let i = 0; i < 60; i++) q.take('a')
    }
    now = T0 + 5 * 60_000
    expect(retryAtOf(() => q.take('a'))).toEqual(new Date(T0 + 3_600_000))
    // 300 in the next hour reach 600 for the day: refused until midnight.
    for (let m = 0; m < 5; m++) {
      now = T0 + 3_600_000 + m * 60_000
      for (let i = 0; i < 60; i++) q.take('a')
    }
    now = T0 + 2 * 3_600_000
    expect(retryAtOf(() => q.take('a'))).toEqual(MIDNIGHT)
  })
})
