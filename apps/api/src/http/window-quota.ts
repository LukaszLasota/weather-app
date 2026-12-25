import { windowEnd, windowStart } from '../budget/budget-windows.js'

/** How many a client may take in each window; no number is no limit. */
export interface WindowLimits {
  minute?: number
  hour?: number
  day?: number
}

type Kind = keyof WindowLimits
const KINDS: readonly Kind[] = ['minute', 'hour', 'day']
/** More clients than this are counted together in one shared entry. */
export const MAX_TRACKED_CLIENTS = 10_000
/** The key of that shared entry; neither an IP nor an e-mail address, so no client has it. */
const OVERFLOW = 'overflow'
const SWEEP_EVERY_MS = 60_000

interface Window {
  start: number
  count: number
}
type Entry = Record<Kind, Window>

/**
 * Counts what each client (or any other key) took in the current UTC minute,
 * hour and day, the same windows as the call budget.
 *
 * Memory is bounded: past MAX_TRACKED_CLIENTS clients, new ones share one
 * entry with the minute and hour limits only, so every quota needs one of
 * these two. A flood of addresses then limits its newcomers together, and new
 * visitors get through again within an hour after it stops, instead of being
 * locked out for the rest of the day. A restart forgets the counts.
 *
 * With `replace` a new client takes the place of the one that took the least
 * in this hour instead, and starts from what that one took: whoever is pushed
 * out and comes back has not gained anything. That is for keys a stranger can
 * make up at no cost, and for an hour limit only.
 */
export abstract class WindowQuota {
  private readonly entries = new Map<string, Entry>()
  private lastSweep = Number.NEGATIVE_INFINITY
  /** The most that a replaced client had taken in this hour. */
  private floor: Window = { start: Number.NaN, count: 0 }
  /** The UTC day the last sweep ran in. */
  private sweptDay = Number.NaN

  constructor(
    private readonly limits: WindowLimits,
    private readonly clock: () => number = () => Date.now(),
    private readonly pastCap: 'share' | 'replace' = 'share'
  ) {}

  /** The error for a client whose window is full until `retryAt`. */
  protected abstract refusal(retryAt: Date): Error

  /**
   * Takes one for `client`. Throws the refusal when a window is full, with
   * the end of the full window that ends last. A refused one is not counted.
   * The answer gives this one back, when it turns out not to count.
   */
  take(client: string): () => void {
    const now = this.clock()
    this.sweep(now)
    const [key, entry] = this.entryFor(client, now)

    let retryAt: number | undefined
    for (const kind of KINDS) {
      const start = windowStart(kind, new Date(now)).getTime()
      if (entry[kind].start !== start) entry[kind] = { start, count: 0 }
      else if (
        entry[kind].count >= (this.limits[kind] ?? Infinity) &&
        !(kind === 'day' && key === OVERFLOW)
      ) {
        const end = windowEnd(kind, new Date(now)).getTime()
        if (retryAt === undefined || end > retryAt) retryAt = end
      }
    }
    if (retryAt !== undefined) throw this.refusal(new Date(retryAt))
    // These very windows: a later one must not lose what it counted itself.
    let taken = KINDS.map((kind) => entry[kind])
    for (const window of taken) window.count++
    return () => {
      for (const window of taken) window.count--
      taken = []
    }
  }

  /**
   * Starts counting anew for one client, from now on in an entry of its own
   * even past the cap. Only for something rare, because the cap is for memory.
   */
  forget(client: string): void {
    this.add(client, this.clock())
  }

  /** How many entries are tracked, the shared one included (for tests and the status page). */
  get size(): number {
    return this.entries.size
  }

  /** The entry `client` counts in, and its key: its own, or the shared one past the cap. */
  private entryFor(client: string, now: number): [string, Entry] {
    const known = this.entries.get(client)
    if (known) return [client, known]
    if (this.entries.size >= MAX_TRACKED_CLIENTS) {
      // A day may have ended since the last sweep: make room before sharing.
      if (windowStart('day', new Date(now)).getTime() !== this.sweptDay) this.sweep(now, true)
      if (this.entries.size >= MAX_TRACKED_CLIENTS && this.pastCap === 'replace')
        this.dropLeastUsed(now)
      else if (this.entries.size >= MAX_TRACKED_CLIENTS)
        return [OVERFLOW, this.entries.get(OVERFLOW) ?? this.add(OVERFLOW, now)]
    }
    const entry = this.add(client, now)
    if (entry.hour.start === this.floor.start) entry.hour.count = this.floor.count
    return [client, entry]
  }

  /** Of those that took the same, the one tracked the longest. */
  private dropLeastUsed(now: number): void {
    const start = windowStart('hour', new Date(now)).getTime()
    if (this.floor.start !== start) this.floor = { start, count: 0 }
    let least: [string, number] | undefined
    for (const [key, { hour }] of this.entries) {
      const count = hour.start === start ? hour.count : 0
      if (least === undefined || count < least[1]) least = [key, count]
      if (count === 0) break
    }
    if (!least) return
    this.entries.delete(least[0])
    this.floor.count = Math.max(this.floor.count, least[1])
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
