/** The Open-Meteo rate-limit windows, all aligned to UTC. */
export type WindowKind = 'minute' | 'hour' | 'day' | 'month'

export const WINDOW_KINDS: readonly WindowKind[] = ['minute', 'hour', 'day', 'month']

/**
 * Our thresholds: half of Open-Meteo's free limits (600 a minute, 5000 an
 * hour, 10 000 a day, 300 000 a month), because the hosting IP is shared
 * with other accounts. Counted in cost units from `X-RateLimit-Cost`.
 */
export const BUDGET_LIMITS = {
  minute: 300,
  hour: 2500,
  day: 5000,
  month: 150_000
} as const satisfies Record<WindowKind, number>

/** Start of the window that holds `now`. */
export function windowStart(kind: WindowKind, now: Date): Date {
  const y = now.getUTCFullYear()
  const m = now.getUTCMonth()
  const d = now.getUTCDate()
  switch (kind) {
    case 'minute':
      return new Date(Date.UTC(y, m, d, now.getUTCHours(), now.getUTCMinutes()))
    case 'hour':
      return new Date(Date.UTC(y, m, d, now.getUTCHours()))
    case 'day':
      return new Date(Date.UTC(y, m, d))
    case 'month':
      return new Date(Date.UTC(y, m, 1))
  }
}

/** End of the window that holds `now`: the start of the next one. */
export function windowEnd(kind: WindowKind, now: Date): Date {
  const start = windowStart(kind, now)
  switch (kind) {
    case 'minute':
      return new Date(start.getTime() + 60_000)
    case 'hour':
      return new Date(start.getTime() + 3_600_000)
    case 'day':
      return new Date(start.getTime() + 86_400_000)
    case 'month':
      // Date.UTC rolls month 12 over into January of the next year.
      return new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1))
  }
}

/** The longest block a 429 can set: a broken header must not stop us for good. */
export const MAX_BLOCK_MS = 31 * 86_400_000
/**
 * The shortest block: "Retry-After: 0", or a daily limit hit a moment before
 * midnight UTC, must not let the next request hit the 429 again at once
 * (Open-Meteo's windows may not be aligned to UTC like ours).
 */
export const MIN_BLOCK_MS = 60_000
const DEFAULT_BLOCK_MS = 3_600_000
const REASON_WINDOWS = new Map<string, WindowKind>([
  ['minutely', 'minute'],
  ['hourly', 'hour'],
  ['daily', 'day'],
  ['monthly', 'month']
])

/**
 * Until when to stop calling Open-Meteo after a 429:
 * - `Retry-After` as whole seconds or as an HTTP date in the future;
 * - otherwise the window the error `reason` names ("Minutely", "Hourly",
 *   "Daily" or "Monthly API request limit exceeded"), to its end;
 * - "Too many concurrent requests" is over as soon as the others end: the
 *   shortest block;
 * - otherwise one hour.
 * The result is kept between MIN_BLOCK_MS and MAX_BLOCK_MS from now.
 */
export function blockedUntilFrom429(
  retryAfter: string | null,
  reason: string | null,
  now: Date
): Date {
  const cap = (ms: number) =>
    new Date(Math.min(Math.max(ms, now.getTime() + MIN_BLOCK_MS), now.getTime() + MAX_BLOCK_MS))
  const header = retryAfter?.trim() ?? ''
  if (/^\d{1,10}$/.test(header)) return cap(now.getTime() + Number(header) * 1000)
  // An HTTP date ends in GMT; Date.parse alone would also take "2" as a year.
  if (/GMT$/i.test(header)) {
    const date = Date.parse(header)
    if (Number.isFinite(date) && date > now.getTime()) return cap(date)
  }
  const word = /\b(minutely|hourly|daily|monthly)\b/i.exec(reason ?? '')?.[1]?.toLowerCase()
  const kind = word ? REASON_WINDOWS.get(word) : undefined
  if (kind) return cap(windowEnd(kind, now).getTime())
  if (/\bconcurrent\b/i.test(reason ?? '')) return cap(now.getTime() + MIN_BLOCK_MS)
  return cap(now.getTime() + DEFAULT_BLOCK_MS)
}
