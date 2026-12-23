import type { CachePolicy, CachedResult } from './cached-fetcher.js'

/**
 * One value of a source, held in memory. Past its freshness time the caller
 * waits for a new one, unlike with CachedFetcher; the old one is only for
 * when that fails, until `staleMs` later. For small data that must be
 * current and that need not survive a restart. `load` must settle in bounded
 * time: every caller waits for the load in progress. After a failed load the
 * source is left alone for `pauseMs`, whatever the error was.
 */
export class HeldValue<T> {
  private held: { value: T; fetchedAt: Date } | undefined
  private failure: { error: unknown; retryAt: number } | undefined
  private inFlight: Promise<void> | undefined

  constructor(
    private readonly load: () => Promise<T>,
    private readonly policy: CachePolicy,
    private readonly pauseMs: number
  ) {}

  /** The value; rejects with the last load's error when there is none to give. */
  async get(): Promise<CachedResult<T>> {
    const hit = this.current('hit')
    if (hit && !hit.stale) return hit
    if (Date.now() >= (this.failure?.retryAt ?? 0)) {
      this.inFlight ??= this.reload().finally(() => (this.inFlight = undefined))
      await this.inFlight
    }
    const result = this.current('miss')
    if (result) return result
    throw this.failure?.error
  }

  private async reload(): Promise<void> {
    try {
      this.held = { value: await this.load(), fetchedAt: new Date() }
      this.failure = undefined
    } catch (error) {
      this.failure = { error, retryAt: Date.now() + this.pauseMs }
    }
  }

  /** What is held, unless it is too old; `outcome` when it is fresh. */
  private current(outcome: 'hit' | 'miss'): CachedResult<T> | null {
    if (!this.held) return null
    const age = Date.now() - this.held.fetchedAt.getTime()
    if (age >= this.policy.freshMs + this.policy.staleMs) return null
    const stale = age >= this.policy.freshMs
    return {
      ...this.held,
      freshUntil: new Date(this.held.fetchedAt.getTime() + this.policy.freshMs),
      stale,
      outcome: stale ? 'stale' : outcome
    }
  }
}
