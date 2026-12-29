const HOUR_MS = 3_600_000

const inWarsaw = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Warsaw',
  hourCycle: 'h23',
  hour: 'numeric'
})

/** The hour on Polish clocks at `utc` (ms), 0 to 23. */
export const warsawHour = (utc: number): number => Number(inWarsaw.format(utc))

const dateInWarsaw = new Intl.DateTimeFormat('en-US', {
  timeZone: 'Europe/Warsaw',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric'
})

/** The date in Poland on the day after `now`, "2026-12-30". */
export function warsawTomorrow(now: Date): string {
  const parts = dateInWarsaw.formatToParts(now)
  const part = (type: 'year' | 'month' | 'day') =>
    Number(parts.find((one) => one.type === type)!.value)
  // Counted from the date: a day in Poland has 23 or 25 hours twice a year.
  const tomorrow = Date.UTC(part('year'), part('month') - 1, part('day') + 1)
  return new Date(tomorrow).toISOString().slice(0, 10)
}

/** Hours Polish time is ahead of UTC at `utc` (ms): 1 or 2. */
function offsetHours(utc: number): number {
  return (warsawHour(utc) - new Date(utc).getUTCHours() + 24) % 24
}

/**
 * A time as the sources write it, "2026-11-21 12:00:00", read as UTC; null
 * when it is no such time.
 */
export function utcTime(text: string): Date | null {
  const trimmed = text.trim()
  // Also a guard for Intl below, which throws for a year far out of range.
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}:\d{2}$/.test(trimmed)) return null
  const iso = `${trimmed.replace(' ', 'T')}.000Z`
  const time = new Date(iso)
  // Compared, since 30 February would be read as 2 March.
  return !Number.isNaN(time.getTime()) && time.toISOString() === iso ? time : null
}

/**
 * A Polish local time as the sources write it, "2026-11-21 12:00:00", in UTC;
 * null when it is no such time. An hour that comes twice (October) is the
 * first of the two, one that is skipped (March) the hour after it.
 */
export function warsawToUtc(text: string): Date | null {
  const local = utcTime(text)?.getTime()
  if (local === undefined) return null
  const summer = local - 2 * HOUR_MS
  return new Date(offsetHours(summer) === 2 ? summer : local - HOUR_MS)
}
