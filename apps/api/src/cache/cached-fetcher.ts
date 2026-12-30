import { Logger } from '@nestjs/common'
import type { z } from 'zod'
import type { CacheStore } from './cache-store.js'

export interface CachePolicy {
  /** How long a loaded value is fresh. */
  freshMs: number
  /** How long after that it may still be served, stale, while it refreshes. */
  staleMs: number
}

export interface CachedResult<T> {
  value: T
  fetchedAt: Date
  freshUntil: Date
  stale: boolean
  outcome: 'hit' | 'miss' | 'stale'
}

export interface CachedGetOptions {
  /**
   * Called before every load, also a background refresh: may throw to refuse
   * it (the per-IP new-places quota). A miss rejects with that error; a
   * stale entry is served without refreshing.
   */
  beforeLoad?: () => void
  /**
   * How long a stale entry waits for its refresh, whose value is then served
   * instead; by default not at all.
   */
  waitMs?: number
  /** The kind of entry (`forecast`) for logs, which never carry the key. */
  label?: string
}

/** A load returned a value its schema rejects (a source or mapper bug). */
export class LoadedValueInvalidError extends Error {
  constructor() {
    super('The loaded value does not match its schema')
    this.name = 'LoadedValueInvalidError'
  }
}

/**
 * For `waitMs`: how long the first visitor in a while waits for newer weather.
 * The source mostly answers within a second; when it is silent, the old one
 * is served.
 */
export const REFRESH_WAIT_MS = 2000

/** No background refresh of a key for this long after one failed. */
export const REFRESH_BACKOFF_MS = 60_000
/** Above this many backoff records, expired ones are dropped. */
const MAX_BACKOFF_RECORDS = 1000

/**
 * Stale-while-revalidate over a CacheStore, with one load per key at a time
 * (in this process). Stored values are checked with the caller's schema: an
 * entry that does not match (written by another version of the code) counts
 * as missing.
 */
export class CachedFetcher {
  private readonly logger = new Logger(CachedFetcher.name)
  private readonly inFlight = new Map<string, Promise<CachedResult<unknown>>>()
  private readonly noRefreshUntil = new Map<string, number>()

  constructor(
    private readonly store: CacheStore,
    private readonly clock: () => Date = () => new Date()
  ) {}

  /**
   * The value for `key`: fresh from the store, stale from the store (and
   * refreshed in the background, for which `waitMs` can wait), or loaded now. `load` must settle in
   * bounded time (the Open-Meteo client gives up after about 8 s): every caller of
   * the key waits for the load in progress. `schema` checks both a loaded
   * value and, later, the stored copy of its output, so it must accept its own
   * output: no `.transform` or `z.coerce` that changes the type. A StorageUnavailableError
   * from reading the store is passed on: without the store there is no
   * budget check either, so nothing is loaded (fail closed).
   */
  async get<T>(
    key: string,
    schema: z.ZodType<T>,
    policy: CachePolicy,
    load: () => Promise<T>,
    options: CachedGetOptions = {}
  ): Promise<CachedResult<T>> {
    const entry = await this.store.get(key)
    const now = this.clock()
    if (entry && now < entry.staleUntil) {
      const parsed = schema.safeParse(entry.value)
      if (parsed.success) {
        const cached = {
          value: parsed.data,
          fetchedAt: entry.fetchedAt,
          freshUntil: entry.freshUntil
        }
        if (now < entry.freshUntil) return { ...cached, stale: false, outcome: 'hit' }
        const refresh = this.refreshInBackground(key, schema, policy, load, options, now)
        const newer = options.waitMs ? await within(refresh, options.waitMs) : undefined
        return newer ?? { ...cached, stale: true, outcome: 'stale' }
      }
    }
    const pending = this.inFlight.get(key) as Promise<CachedResult<T>> | undefined
    if (pending) return pending
    options.beforeLoad?.()
    return this.startLoad(key, schema, policy, load, options.label)
  }

  /** Resolves once every load in progress has finished (tests, shutdown). */
  async idle(): Promise<void> {
    while (this.inFlight.size > 0) await Promise.allSettled([...this.inFlight.values()])
  }

  /** The refresh in progress, started now if need be. Never rejects; undefined: no newer value. */
  private refreshInBackground<T>(
    key: string,
    schema: z.ZodType<T>,
    policy: CachePolicy,
    load: () => Promise<T>,
    options: CachedGetOptions,
    now: Date
  ): Promise<CachedResult<T> | undefined> {
    const none = Promise.resolve(undefined)
    const pending = this.inFlight.get(key) as Promise<CachedResult<T>> | undefined
    if (pending) return pending.catch(() => undefined)
    const until = this.noRefreshUntil.get(key)
    if (until !== undefined) {
      if (now.getTime() < until) return none
      this.noRefreshUntil.delete(key)
    }
    try {
      options.beforeLoad?.()
    } catch {
      return none
    }
    return this.startLoad(key, schema, policy, load, options.label).catch((err: unknown) => {
      this.logger.warn(`Background refresh of ${labelOf(options)} failed: ${errorName(err)}`)
      this.blockRefresh(key)
      return undefined
    })
  }

  private startLoad<T>(
    key: string,
    schema: z.ZodType<T>,
    policy: CachePolicy,
    load: () => Promise<T>,
    label: string | undefined
  ): Promise<CachedResult<T>> {
    const promise = this.loadAndStore(key, schema, policy, load, label).finally(() => {
      this.inFlight.delete(key)
    })
    this.inFlight.set(key, promise)
    return promise
  }

  private async loadAndStore<T>(
    key: string,
    schema: z.ZodType<T>,
    policy: CachePolicy,
    load: () => Promise<T>,
    label: string | undefined
  ): Promise<CachedResult<T>> {
    // Checked like a stored entry: a value the schema rejects would be cached,
    // read back as a miss, and loaded from the source on every request.
    const parsed = schema.safeParse(await load())
    if (!parsed.success) throw new LoadedValueInvalidError()
    const value = parsed.data
    const fetchedAt = this.clock()
    const freshUntil = new Date(fetchedAt.getTime() + policy.freshMs)
    const staleUntil = new Date(freshUntil.getTime() + policy.staleMs)
    try {
      await this.store.set(key, { value, fetchedAt, freshUntil, staleUntil })
    } catch (err) {
      // The value is good; a miss just loads it again. A stale hit does not
      // refresh it for a while, or every hit would call the source.
      this.blockRefresh(key)
      this.logger.warn(`Could not store a ${labelOf({ label })} entry: ${errorName(err)}`)
    }
    return { value, fetchedAt, freshUntil, stale: false, outcome: 'miss' }
  }

  private blockRefresh(key: string): void {
    const now = this.clock().getTime()
    if (this.noRefreshUntil.size >= MAX_BACKOFF_RECORDS) {
      for (const [other, until] of this.noRefreshUntil)
        if (until <= now) this.noRefreshUntil.delete(other)
    }
    this.noRefreshUntil.set(key, now + REFRESH_BACKOFF_MS)
  }
}

/** What `promise` gives within `ms`, or undefined. */
function within<T>(promise: Promise<T>, ms: number): Promise<T | undefined> {
  let timer: NodeJS.Timeout
  const late = new Promise<undefined>((resolve) => {
    timer = setTimeout(() => resolve(undefined), ms)
  })
  return Promise.race([promise, late]).finally(() => clearTimeout(timer))
}

const labelOf = (options: CachedGetOptions) => options.label ?? 'cache'

/** The error's class name only: messages can carry the key or the source URL. */
function errorName(err: unknown): string {
  return err instanceof Error ? err.name : 'unknown error'
}
