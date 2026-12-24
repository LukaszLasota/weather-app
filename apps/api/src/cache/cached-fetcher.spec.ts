import { Logger } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { z } from 'zod'
import { StorageUnavailableError } from '../db/storage-error.js'
import type { CacheStore, StoredEntry } from './cache-store.js'
import { CachedFetcher, LoadedValueInvalidError, type CachePolicy } from './cached-fetcher.js'

class MemoryStore implements CacheStore {
  readonly entries = new Map<string, StoredEntry>()
  failGet: Error | undefined
  failSet: Error | undefined
  get(key: string): Promise<StoredEntry | undefined> {
    if (this.failGet) return Promise.reject(this.failGet)
    return Promise.resolve(this.entries.get(key))
  }
  set(key: string, entry: StoredEntry): Promise<void> {
    if (this.failSet) return Promise.reject(this.failSet)
    this.entries.set(key, entry)
    return Promise.resolve()
  }
  deleteExpired(): Promise<number> {
    return Promise.resolve(0)
  }
}

const schema = z.object({ temp: z.number() })
type Value = z.infer<typeof schema>
const policy: CachePolicy = { freshMs: 60_000, staleMs: 3_600_000 }
const KEY = 'current:v1:50.1:19.9'
const T0 = Date.parse('2026-12-17T12:00:00.000Z')

let now: number
let store: MemoryStore
let fetcher: CachedFetcher
let warn: ReturnType<typeof spyOnWarn>
const spyOnWarn = () => vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})

beforeEach(() => {
  now = T0
  store = new MemoryStore()
  fetcher = new CachedFetcher(store, () => new Date(now))
  warn = spyOnWarn()
})
afterEach(() => vi.restoreAllMocks())

/** A cached entry fetched at `fetchedAt` under `policy`. */
function seed(value: unknown, fetchedAt = T0): void {
  store.entries.set(KEY, {
    value,
    fetchedAt: new Date(fetchedAt),
    freshUntil: new Date(fetchedAt + policy.freshMs),
    staleUntil: new Date(fetchedAt + policy.freshMs + policy.staleMs)
  })
}

const loader = (temp: number) => vi.fn(() => Promise.resolve<Value>({ temp }))
const get = (load: () => Promise<Value>, beforeLoad?: () => void, waitMs?: number) =>
  fetcher.get(KEY, schema, policy, load, { beforeLoad, label: 'current', waitMs })

describe('CachedFetcher', () => {
  it('serves a fresh entry without loading', async () => {
    seed({ temp: 1 })
    now = T0 + 30_000
    const load = loader(2)
    const result = await get(load)
    expect(result).toEqual({
      value: { temp: 1 },
      fetchedAt: new Date(T0),
      freshUntil: new Date(T0 + policy.freshMs),
      stale: false,
      outcome: 'hit'
    })
    expect(load).not.toHaveBeenCalled()
  })

  it('serves a stale entry at once and refreshes it once in the background', async () => {
    seed({ temp: 1 })
    now = T0 + policy.freshMs + 1
    const load = loader(2)
    const beforeLoad = vi.fn()
    const results = await Promise.all([get(load, beforeLoad), get(load, beforeLoad)])
    for (const result of results)
      expect(result).toMatchObject({ value: { temp: 1 }, stale: true, outcome: 'stale' })
    await fetcher.idle()
    expect(load).toHaveBeenCalledTimes(1)
    expect(beforeLoad).toHaveBeenCalledTimes(1)
    expect(await get(load)).toMatchObject({ value: { temp: 2 }, stale: false, outcome: 'hit' })
  })

  it('waits for the refresh of a stale entry when asked to, once for all callers', async () => {
    seed({ temp: 1 })
    now = T0 + policy.freshMs + 1
    const load = loader(2)
    const results = await Promise.all([get(load, undefined, 1000), get(load, undefined, 1000)])
    for (const result of results)
      expect(result).toMatchObject({
        value: { temp: 2 },
        fetchedAt: new Date(now),
        stale: false,
        outcome: 'miss'
      })
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('serves the stale entry when its refresh takes too long, and keeps the newer one', async () => {
    vi.useFakeTimers()
    try {
      seed({ temp: 1 })
      now = T0 + policy.freshMs + 1
      const load = vi.fn(
        () => new Promise<Value>((resolve) => setTimeout(() => resolve({ temp: 2 }), 1500))
      )
      const served = vi.fn()
      const waiting = get(load, undefined, 1000).then(served)
      await vi.advanceTimersByTimeAsync(999)
      expect(served).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(1)
      await waiting
      expect(served.mock.calls[0]![0]).toMatchObject({ value: { temp: 1 }, stale: true })
      await vi.advanceTimersByTimeAsync(500)
      expect(await get(load)).toMatchObject({ value: { temp: 2 }, outcome: 'hit' })
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not wait when there is no refresh: it failed, was refused or is held off', async () => {
    seed({ temp: 1 })
    now = T0 + policy.freshMs + 1
    const old = { value: { temp: 1 }, stale: true, outcome: 'stale' }
    // An hour: a wait would run into the test's own time limit.
    const refuse = () => {
      throw new Error('quota')
    }
    expect(await get(loader(2), refuse, 3_600_000)).toMatchObject(old)
    const load = vi.fn(() => Promise.reject(new Error('down')))
    const both = await Promise.all([
      get(load, undefined, 3_600_000),
      get(load, undefined, 3_600_000)
    ])
    for (const result of both) expect(result).toMatchObject(old)
    expect(await get(load, undefined, 3_600_000)).toMatchObject(old)
    expect(load).toHaveBeenCalledTimes(1)
  })

  it('does not refresh a key in the background for 60 s after a failed refresh', async () => {
    seed({ temp: 1 })
    now = T0 + policy.freshMs + 1
    const load = vi.fn(() => Promise.reject(new Error('down')))
    await get(load)
    await fetcher.idle()
    expect(load).toHaveBeenCalledTimes(1)
    expect(warn).toHaveBeenCalledWith('Background refresh of current failed: Error')
    now += 59_999
    expect(await get(load)).toMatchObject({ value: { temp: 1 }, stale: true })
    await fetcher.idle()
    expect(load).toHaveBeenCalledTimes(1)
    now += 1
    await get(load)
    await fetcher.idle()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('serves a stale entry without loading when beforeLoad refuses', async () => {
    seed({ temp: 1 })
    now = T0 + policy.freshMs + 1
    const load = loader(2)
    const result = await get(load, () => {
      throw new Error('quota')
    })
    await fetcher.idle()
    expect(result).toMatchObject({ value: { temp: 1 }, stale: true, outcome: 'stale' })
    expect(load).not.toHaveBeenCalled()
  })

  it('loads a missing key once for concurrent callers', async () => {
    let resolve!: (value: Value) => void
    const load = vi.fn(() => new Promise<Value>((r) => (resolve = r)))
    const beforeLoad = vi.fn()
    const pending = Array.from({ length: 10 }, () => get(load, beforeLoad))
    await vi.waitFor(() => expect(load).toHaveBeenCalled())
    resolve({ temp: 3 })
    const results = await Promise.all(pending)
    expect(load).toHaveBeenCalledTimes(1)
    expect(beforeLoad).toHaveBeenCalledTimes(1)
    for (const result of results)
      expect(result).toEqual({
        value: { temp: 3 },
        fetchedAt: new Date(T0),
        freshUntil: new Date(T0 + policy.freshMs),
        stale: false,
        outcome: 'miss'
      })
    expect(store.entries.get(KEY)).toEqual({
      value: { temp: 3 },
      fetchedAt: new Date(T0),
      freshUntil: new Date(T0 + policy.freshMs),
      staleUntil: new Date(T0 + policy.freshMs + policy.staleMs)
    })
  })

  it('rejects a miss with the error beforeLoad throws, without loading', async () => {
    const load = loader(2)
    const refused = new Error('too many new places')
    await expect(
      get(load, () => {
        throw refused
      })
    ).rejects.toBe(refused)
    expect(load).not.toHaveBeenCalled()
  })

  it('reloads and replaces an entry that does not match the schema', async () => {
    seed({ foo: 1 })
    const load = loader(4)
    expect(await get(load)).toMatchObject({ value: { temp: 4 }, outcome: 'miss' })
    expect(store.entries.get(KEY)?.value).toEqual({ temp: 4 })
  })

  it('reloads an entry past its stale window', async () => {
    seed({ temp: 1 })
    now = T0 + policy.freshMs + policy.staleMs
    expect(await get(loader(5))).toMatchObject({ value: { temp: 5 }, outcome: 'miss' })
  })

  it('passes a failed load on, and loads again next time', async () => {
    const failure = new Error('source down')
    const load = vi.fn<() => Promise<Value>>().mockRejectedValueOnce(failure)
    load.mockResolvedValueOnce({ temp: 6 })
    await expect(get(load)).rejects.toBe(failure)
    expect(await get(load)).toMatchObject({ value: { temp: 6 }, outcome: 'miss' })
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('fails closed when the store cannot be read', async () => {
    const error = new StorageUnavailableError(new Error('down'))
    store.failGet = error
    const load = loader(7)
    await expect(get(load)).rejects.toBe(error)
    expect(load).not.toHaveBeenCalled()
  })

  it('still returns a loaded value the store could not save', async () => {
    store.failSet = new StorageUnavailableError(new Error('down'))
    expect(await get(loader(8))).toMatchObject({ value: { temp: 8 }, outcome: 'miss' })
    expect(warn).toHaveBeenCalledWith('Could not store a current entry: StorageUnavailableError')
  })

  it('lets a miss join a background refresh, and share its failure', async () => {
    seed({ temp: 1 })
    now = T0 + policy.freshMs + 1
    let reject!: (error: Error) => void
    const load = vi.fn(() => new Promise<Value>((_, r) => (reject = r)))
    const beforeLoad = vi.fn()
    await get(load, beforeLoad)
    // The entry expires while its refresh is still running.
    now = T0 + policy.freshMs + policy.staleMs
    const joined = get(load, beforeLoad)
    const failure = new Error('down')
    reject(failure)
    await expect(joined).rejects.toBe(failure)
    expect(load).toHaveBeenCalledTimes(1)
    expect(beforeLoad).toHaveBeenCalledTimes(1)
  })

  it('does not refresh in the background for 60 s after the store could not save', async () => {
    seed({ temp: 1 })
    now = T0 + policy.freshMs + 1
    store.failSet = new StorageUnavailableError(new Error('down'))
    const load = loader(2)
    await get(load)
    await fetcher.idle()
    store.failSet = undefined
    await get(load)
    await fetcher.idle()
    expect(load).toHaveBeenCalledTimes(1)
    now += 60_000
    await get(load)
    await fetcher.idle()
    expect(load).toHaveBeenCalledTimes(2)
  })

  it('rejects a loaded value that does not match the schema, without storing it', async () => {
    const load = vi.fn(() => Promise.resolve({ temp: 'warm' } as unknown as Value))
    await expect(get(load)).rejects.toBeInstanceOf(LoadedValueInvalidError)
    expect(store.entries.has(KEY)).toBe(false)
  })

  it('never logs the cache key', async () => {
    seed({ temp: 1 })
    now = T0 + policy.freshMs + 1
    store.failSet = new Error(`write failed for ${KEY}`)
    await get(() => Promise.reject(new Error(`load failed for ${KEY}`)))
    await fetcher.idle()
    await get(loader(9)).catch(() => {})
    for (const call of warn.mock.calls) expect(String(call[0])).not.toContain('50.1')
  })
})
