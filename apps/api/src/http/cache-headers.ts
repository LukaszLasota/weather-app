/** What a response was built from: one or more cache results. */
export interface Freshness {
  stale: boolean
  freshUntil: Date
}

/** For responses that must never be cached: errors, health, status. */
export const NO_STORE = 'no-store'

/**
 * Cache-Control for a response built from `parts`: `no-cache` when any part
 * is stale (it is being refreshed), else `public, max-age=` the seconds until
 * the first part expires, at most `maxAgeSeconds`.
 */
export function cacheControl(parts: Freshness[], now: Date, maxAgeSeconds = Infinity): string {
  if (parts.some((part) => part.stale)) return 'no-cache'
  const untilFirst = Math.min(...parts.map((part) => part.freshUntil.getTime())) - now.getTime()
  const seconds = Math.min(maxAgeSeconds, Math.max(0, Math.floor(untilFirst / 1000)))
  return `public, max-age=${seconds}`
}
