// `locale` is the page's BCP 47 tag (pl-PL, en-GB from the i18n locale's
// `language`): a bare "en" would give the US order of day and month.
//
// Times from the API are the place's local wall-clock time without an offset
// ("2026-12-17T15:00"). They are formatted as UTC so the browser's own time
// zone never shifts them.

const MINUTE_MS = 60_000

function asUtc(local: string): Date {
  return new Date(`${local.length === 10 ? `${local}T00:00` : local}:00Z`)
}

/** "15:00" in either language. */
export function formatLocalTime(local: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'UTC'
  }).format(asUtc(local))
}

/** "śr 16" (short), "śr. 16 grudnia" (medium) or "środa, 16 grudnia" (long); accepts a date or a date-time. */
export function formatLocalDay(
  local: string,
  locale: string,
  style: 'short' | 'medium' | 'long'
): string {
  const date = asUtc(local.slice(0, 10))
  if (style !== 'short') {
    const text = new Intl.DateTimeFormat(locale, {
      weekday: style === 'long' ? 'long' : 'short',
      day: 'numeric',
      month: 'long',
      timeZone: 'UTC'
    }).format(date)
    // "śr., 16 grudnia" has a comma too many.
    return style === 'medium' ? text.replace('.,', '.') : text
  }
  const weekday = new Intl.DateTimeFormat(locale, { weekday: 'short', timeZone: 'UTC' })
    .format(date)
    .replace(/\.$/, '')
  return `${weekday} ${date.getUTCDate()}`
}

/** "20 lipca 2024" or "20 July 2024": a day of a year long past. */
export function formatLocalDate(local: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC'
  }).format(asUtc(local))
}

export function dayLength(
  sunrise: string | null,
  sunset: string | null
): { hours: number; minutes: number } | null {
  if (!sunrise || !sunset) return null
  const minutes = Math.round((asUtc(sunset).getTime() - asUtc(sunrise).getTime()) / MINUTE_MS)
  // Polar day or night can give odd pairs; there is no day length to show then.
  if (minutes < 0) return null
  return { hours: Math.floor(minutes / 60), minutes: minutes % 60 }
}

/** The place's current local time in the API's format, to mark "now" in a forecast. */
export function placeNow(utcOffsetSeconds: number, now: Date = new Date()): string {
  return new Date(now.getTime() + utcOffsetSeconds * 1000).toISOString().slice(0, 16)
}
