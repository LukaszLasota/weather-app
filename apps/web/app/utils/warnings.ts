import type {
  County,
  HydroWarning,
  MeteoWarning,
  VoivodeshipCode,
  WarningLevel,
  WarningsResponse
} from '@weatherhub/shared'

/**
 * IMGW's names of what it warns about, from its tables of criteria, to the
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
  roztopy: 'thaw',
  'gwałtowne wzrosty stanów wody': 'rise',
  'wezbranie z przekroczeniem stanów ostrzegawczych': 'overWarning',
  'wezbranie z przekroczeniem stanów alarmowych': 'overAlarm',
  'susza hydrologiczna': 'drought'
} as const

export type WarningEvent = (typeof EVENTS)[keyof typeof EVENTS]

/** The translation key of an event, or null for a name we do not know. */
export function warningEvent(name: string): WarningEvent | null {
  const key = name
    .trim()
    .toLocaleLowerCase('pl')
    .replace(/\s*\/\s*/g, '/')
    .replace(/\s+/g, ' ')
  // hasOwnProperty, not Object.hasOwn: the latter is missing before Safari 15.4.
  const known = Object.prototype.hasOwnProperty.call(EVENTS, key)
  return known ? EVENTS[key as keyof typeof EVENTS] : null
}

/** Yellow, orange and red, as IMGW marks its levels; the level is always written out too. */
export const LEVEL_CLASS: Record<WarningLevel, string> = {
  1: 'border-warning-border bg-warning-bg text-warning-text',
  2: 'border-severe-border bg-severe-bg text-severe-text',
  3: 'border-error-border bg-error-bg text-error-text'
}

/** What to say of a list besides its warnings. */
export function warningsNotes(list: {
  status: string
  complete: boolean
  warnings: readonly unknown[]
  staleSince: string | null
}) {
  const doubt = list.status === 'error' ? 'failed' : list.complete ? null : 'incomplete'
  const empty = list.warnings.length === 0
  return {
    /** Why a warning may be missing. */
    doubt,
    /** That what is shown is from an old list. */
    old: list.staleSince !== null && doubt !== 'failed' && !(empty && doubt === null),
    /** That there are none: only when nothing is in doubt. */
    none: empty && doubt === null
  } as const
}

/** In force at `now` (ms), not only announced. */
export const isInForce = (warning: { from: string }, now: number) => Date.parse(warning.from) <= now

/**
 * The warnings for a county, or with null for all of them, that have not
 * ended by `now` (ms), the most serious first; of the same level, the one
 * that starts first.
 */
export function warningsFor(
  warnings: readonly MeteoWarning[],
  countyCode: string | null,
  now: number
): MeteoWarning[] {
  return warnings
    .filter(
      (w) => (countyCode === null || w.counties.includes(countyCode)) && Date.parse(w.to) > now
    )
    .sort((a, b) => b.level - a.level || Date.parse(a.from) - Date.parse(b.from))
}

/**
 * The warnings about rivers in a voivodeship, or with null in the country,
 * that have not ended by `now` (ms), the most serious first and droughts, which have no level, last.
 */
export function riverWarningsFor(
  warnings: readonly HydroWarning[],
  voivodeship: VoivodeshipCode | null,
  now: number
): HydroWarning[] {
  return warnings
    .filter(
      (w) =>
        (voivodeship === null || w.areas.some((area) => area.voivodeship === voivodeship)) &&
        (w.to === null || Date.parse(w.to) > now)
    )
    .sort((a, b) => (b.level ?? 0) - (a.level ?? 0) || Date.parse(a.from) - Date.parse(b.from))
}

const MINUTE_MS = 60_000
/** The oldest a list from the API can be, with a minute for the way: see docs/api.md, Warnings. */
const OLDEST_MS = { fresh: 11 * MINUTE_MS, stale: 191 * MINUTE_MS }

/**
 * What to add to this computer's time (ms) to pick warnings by. 0, unless a
 * list just received would come from the future or be older than the API
 * gives any: then this computer's clock is wrong, and with it a warning in
 * force could pass for one that ended. The time of the list is right enough.
 */
export function clockSkew(list: { fetchedAt: string; stale: boolean }, now: number): number {
  const age = now - Date.parse(list.fetchedAt)
  const oldest = list.stale ? OLDEST_MS.stale : OLDEST_MS.fresh
  return age < -MINUTE_MS || age > oldest ? -age : 0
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
  // Whole seconds, as the parts below have no smaller ones.
  const at = new Date(Math.floor(Date.parse(iso) / 1000) * 1000)
  if (Number.isNaN(at.getTime())) return 0
  const get = Object.fromEntries(parts.formatToParts(at).map((p) => [p.type, Number(p.value)]))
  const local = Date.UTC(get.year!, get.month! - 1, get.day, get.hour, get.minute, get.second)
  return (local - at.getTime()) / 1000
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

const isPart = (part: unknown) => part === null || (isObject(part) && Array.isArray(part.warnings))

/** Whether an answer has the shape the page reads (not, say, an HTML page from a misrouted /api). */
export const isWarnings = (body: unknown): body is WarningsResponse =>
  isObject(body) && isPart(body.meteo) && isPart(body.hydro)
