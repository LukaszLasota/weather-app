import { WindowQuota } from './window-quota.js'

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

/**
 * Counts how many places a client fetched from the source (cache misses), so
 * one client takes at most `limits.day` of a budget day. A restart forgets
 * the counts, which only errs towards a few more fetches: the call budget
 * still applies.
 */
export class NewPlacesQuota extends WindowQuota {
  constructor(limits: NewPlacesLimits = NEW_PLACES_LIMITS, clock?: () => number) {
    super(limits, clock)
  }

  protected override refusal(retryAt: Date): Error {
    return new TooManyNewPlacesError(retryAt)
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
