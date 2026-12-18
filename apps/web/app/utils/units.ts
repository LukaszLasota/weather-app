// The API is metric; the front end converts for display. Values and units are
// joined with a no-break space so they never wrap apart.

export type TemperatureUnit = 'c' | 'f'
export type WindUnit = 'kmh' | 'ms' | 'mph'
export type CompassPoint = 'N' | 'NE' | 'E' | 'SE' | 'S' | 'SW' | 'W' | 'NW'

export const TEMPERATURE_UNITS: readonly TemperatureUnit[] = ['c', 'f']
export const WIND_UNITS: readonly WindUnit[] = ['kmh', 'ms', 'mph']

export const isTemperatureUnit = (value: unknown): value is TemperatureUnit =>
  TEMPERATURE_UNITS.includes(value as TemperatureUnit)
export const isWindUnit = (value: unknown): value is WindUnit =>
  WIND_UNITS.includes(value as WindUnit)

const MISSING = '—'

/** No value to show: missing, or not a real number (never shown as a plausible 0). */
const missing = (value: number | null): value is null => value === null || !Number.isFinite(value)
const NBSP = '\u00a0'
const KMH_PER_MS = 3.6
const KMH_PER_MPH = 1.609344
const POINTS: readonly CompassPoint[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

/** A number in the page's language; never "-0". */
function number(value: number, locale: string, maximumFractionDigits: number, useGrouping = true) {
  const format = new Intl.NumberFormat(locale, { maximumFractionDigits, useGrouping })
  // Values that round to zero lose their sign. (signDisplay: 'negative' would
  // do it, but throws in browsers older than 2022.)
  const zero = format
    .formatToParts(value)
    .every(
      (part) => (part.type !== 'integer' && part.type !== 'fraction') || /^0+$/.test(part.value)
    )
  return format.format(zero ? 0 : value)
}

export function formatTemperature(
  celsius: number | null,
  unit: TemperatureUnit,
  locale: string
): string {
  if (missing(celsius)) return MISSING
  const value = unit === 'f' ? (celsius * 9) / 5 + 32 : celsius
  return `${number(value, locale, 1)}${NBSP}°${unit.toUpperCase()}`
}

export function formatWind(kmh: number | null, unit: WindUnit, locale: string): string {
  if (missing(kmh)) return MISSING
  if (unit === 'ms') return `${number(kmh / KMH_PER_MS, locale, 1)}${NBSP}m/s`
  if (unit === 'mph') return `${number(kmh / KMH_PER_MPH, locale, 0)}${NBSP}mph`
  return `${number(kmh, locale, 0)}${NBSP}km/h`
}

export function formatPrecipitation(mm: number | null, locale: string): string {
  return missing(mm) ? MISSING : `${number(mm, locale, 1)}${NBSP}mm`
}

export function formatPressure(hpa: number | null, locale: string): string {
  // Without grouping: "1014 hPa" in every language.
  return missing(hpa) ? MISSING : `${number(hpa, locale, 0, false)}${NBSP}hPa`
}

export function formatPercent(percent: number | null, locale: string): string {
  if (missing(percent)) return MISSING
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
    percent / 100
  )
}

/** The nearest of the eight compass points for a direction the wind comes from. */
export function compassPoint(degrees: number | null): CompassPoint | null {
  if (missing(degrees)) return null
  const index = Math.round((((degrees % 360) + 360) % 360) / 45) % 8
  return POINTS[index] ?? null
}
