import { windowEnd, windowStart } from '../budget/budget-windows.js'

/** No new place from the source for this client until `retryAt`. */
export class TooManyNewPlacesError extends Error {
  constructor(readonly retryAt: Date) {
    super('Too many new places from this client')
    this.name = 'TooManyNewPlacesError'
  }
}

export interface NewPlacesLimits {
  minute: number
  hour: number
  day: number
}

/** New places (forecast cells and place lookups) a client may fetch from the source. */
export const NEW_PLACES_LIMITS: NewPlacesLimits = { minute: 10, hour: 100, day: 300 }

/**
 * New searches a client may send to the source. Higher than NEW_PLACES_LIMITS:
 * a search box asks as the user types, and every search is cached for 30
 * days, so common names cost nothing after the first visitor.
 */
export const SEARCH_LIMITS: NewPlacesLimits = { minute: 60, hour: 300, day: 600 }

type Kind = keyof NewPlacesLimits
const KINDS: readonly Kind[] = ['minute', 'hour', 'day']
/** More clients than this are counted together in one shared entry. */
export const MAX_TRACKED_CLIENTS = 10_000
/** The key of that shared entry; not a valid IP, so no client can have it. */
const OVERFLOW = 'overflow'
const SWEEP_EVERY_MS = 60_000

interface Window {
  start: number
  count: number
}
type Entry = Record<Kind, Window>

/**
 * Counts how many places a client fetched from the source (cache misses) in
 * the current UTC minute, hour and day, the same windows as the call budget,
 * so one client takes at most `limits.day` of a budget day.
 *
 * Memory is bounded: past MAX_TRACKED_CLIENTS clients, new ones share one
 * entry with the minute and hour limits only (the call budget caps the day).
 * A flood of addresses then limits its newcomers together, and new visitors
 * get through again within an hour after it stops, instead of being locked
 * out for the rest of the day. Kept in memory: a restart forgets the counts, which
 * only errs towards a few more fetches; the call budget still applies.
 */
export class NewPlacesQuota {
  private readonly entries = new Map<string, Entry>()
  private lastSweep = Number.NEGATIVE_INFINITY
  /** The UTC day the last sweep ran in. */
  private sweptDay = Number.NaN

  constructor(
    private readonly limits: NewPlacesLimits = NEW_PLACES_LIMITS,
    private readonly clock: () => number = () => Date.now()
  ) {}

  /**
   * Takes one fetch for `ip`. Throws TooManyNewPlacesError when a window is
   * full; `retryAt` is the end of the full window that ends last. A refused
   * fetch is not counted.
   */
  take(ip: string): void {
    const now = this.clock()
    this.sweep(now)
    const [key, entry] = this.entryFor(ip, now)

    let retryAt: number | undefined
    for (const kind of KINDS) {
      const start = windowStart(kind, new Date(now)).getTime()
      if (entry[kind].start !== start) entry[kind] = { start, count: 0 }
      else if (entry[kind].count >= this.limits[kind] && !(kind === 'day' && key === OVERFLOW)) {
        const end = windowEnd(kind, new Date(now)).getTime()
        if (retryAt === undefined || end > retryAt) retryAt = end
      }
    }
    if (retryAt !== undefined) throw new TooManyNewPlacesError(new Date(retryAt))
    for (const kind of KINDS) entry[kind].count++
  }

  /** How many entries are tracked, the shared one included (for tests and the status page). */
  get size(): number {
    return this.entries.size
  }

  /** The entry `ip` counts in, and its key: its own, or the shared one past the cap. */
  private entryFor(ip: string, now: number): [string, Entry] {
    const known = this.entries.get(ip)
    if (known) return [ip, known]
    if (this.entries.size >= MAX_TRACKED_CLIENTS) {
      // A day may have ended since the last sweep: make room before sharing.
      if (windowStart('day', new Date(now)).getTime() !== this.sweptDay) this.sweep(now, true)
      if (this.entries.size >= MAX_TRACKED_CLIENTS)
        return [OVERFLOW, this.entries.get(OVERFLOW) ?? this.add(OVERFLOW, now)]
    }
    return [ip, this.add(ip, now)]
  }

  private add(key: string, now: number): Entry {
    const entry: Entry = {
      minute: { start: windowStart('minute', new Date(now)).getTime(), count: 0 },
      hour: { start: windowStart('hour', new Date(now)).getTime(), count: 0 },
      day: { start: windowStart('day', new Date(now)).getTime(), count: 0 }
    }
    this.entries.set(key, entry)
    return entry
  }

  /** Drops entries from an earlier UTC day, at most once a minute unless forced. */
  private sweep(now: number, force = false): void {
    if (!force && now - this.lastSweep < SWEEP_EVERY_MS) return
    this.lastSweep = now
    const today = windowStart('day', new Date(now)).getTime()
    this.sweptDay = today
    for (const [key, entry] of this.entries) if (entry.day.start !== today) this.entries.delete(key)
  }
}

/** The same counting with SEARCH_LIMITS: searches have a quota of their own. */
export class SearchQuota extends NewPlacesQuota {
  constructor(limits: NewPlacesLimits = SEARCH_LIMITS, clock?: () => number) {
    super(limits, clock)
  }
}

/**
 * Wraps `fn` so it runs once: later calls repeat its outcome, the same
 * exception included. A request makes one and passes it as `beforeLoad` to
 * both forecast entries, so a new grid cell takes one fetch from the quota.
 */
export function onceForRequest(fn: () => void): () => void {
  let outcome: { error: unknown } | 'ok' | undefined
  return () => {
    if (outcome === undefined) {
      try {
        fn()
        outcome = 'ok'
      } catch (error) {
        outcome = { error }
      }
    }
    if (outcome !== 'ok') throw outcome.error
  }
}
