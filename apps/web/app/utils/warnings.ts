import type { County, MeteoWarning, WarningLevel, WarningsResponse } from '@weatherhub/shared'

/**
 * IMGW's names of what it warns about, from its table of criteria, to the
 * keys of their translations (`warnings.event.*`). The Polish page shows
 * IMGW's own name; a name that is not here stays Polish on the English page.
 */
const EVENTS = {
  'silny wiatr': 'wind',
  burze: 'storms',
  'burze z gradem': 'hail',
  'silny deszcz z burzami': 'stormRain',
  'intensywne opady deszczu': 'rain',
  'intensywne opady śniegu': 'heavySnow',
  'opady śniegu': 'snow',
  'zawieje/zamiecie śnieżne': 'blowingSnow',
  'opady marznące': 'freezingRain',
  oblodzenie: 'ice',
  'gęsta mgła': 'fog',
  'silna mgła': 'fog',
  'mgła intensywnie osadzająca szadź': 'rimeFog',
  'gęsta mgła osadzająca szadź': 'rimeFog',
  upał: 'heat',
  'silny mróz': 'severeCold',
  przymrozki: 'frost',
  roztopy: 'thaw'
} as const

export type WarningEvent = (typeof EVENTS)[keyof typeof EVENTS]

/** The translation key of an event, or null for a name we do not know. */
export function warningEvent(name: string): WarningEvent | null {
  const key = name
    .trim()
    .toLocaleLowerCase('pl')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
  return Object.hasOwn(EVENTS, key) ? EVENTS[key as keyof typeof EVENTS] : null
}

/** Yellow, orange and red, as IMGW marks its levels; the level is always written out too. */
export const LEVEL_CLASS: Record<WarningLevel, string> = {
  1: 'border-warning-border bg-warning-bg text-warning-text',
  2: 'border-severe-border bg-severe-bg text-severe-text',
  3: 'border-error-border bg-error-bg text-error-text'
}

/** In force at `now` (ms), not only announced. */
export const isInForce = (warning: MeteoWarning, now: number) => Date.parse(warning.from) <= now

/**
 * The warnings for a county that have not ended by `now` (ms), the most
 * serious first; of the same level, the one that starts first.
 */
export function warningsFor(
  warnings: readonly MeteoWarning[],
  countyCode: string,
  now: number
): MeteoWarning[] {
  return warnings
    .filter((w) => w.counties.includes(countyCode) && Date.parse(w.to) > now)
    .sort((a, b) => b.level - a.level || Date.parse(a.from) - Date.parse(b.from))
}

/** A city with the rights of a county: their numbers in TERYT start at 61. */
export const isCityCounty = (county: County) => Number(county.code.slice(2)) > 60

const parts = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Warsaw',
  hourCycle: 'h23',
  year: 'numeric',
  month: 'numeric',
  day: 'numeric',
  hour: 'numeric',
  minute: 'numeric',
  second: 'numeric'
})

/** Poland's offset from UTC at an instant, in seconds: 3600, or 7200 in summer. */
export function polishOffsetSeconds(iso: string): number {
  const at = new Date(iso)
  if (Number.isNaN(at.getTime())) return 0
  const get = Object.fromEntries(parts.formatToParts(at).map((p) => [p.type, Number(p.value)]))
  const local = Date.UTC(get.year!, get.month! - 1, get.day, get.hour, get.minute, get.second)
  return Math.round((local - at.getTime()) / 1000)
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** Whether an answer has the shape the page reads (not, say, an HTML page from a misrouted /api). */
export const isWarnings = (body: unknown): body is WarningsResponse =>
  isObject(body) &&
  'meteo' in body &&
  (body.meteo === null || (isObject(body.meteo) && Array.isArray(body.meteo.warnings)))
