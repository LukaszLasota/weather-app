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
const NBSP = '\u00a0'
const KMH_PER_MS = 3.6
const KMH_PER_MPH = 1.609344
const POINTS: readonly CompassPoint[] = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']

/** A number in the page's language; never "-0". */
function number(value: number, locale: string, maximumFractionDigits: number): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits, signDisplay: 'negative' }).format(
    value
  )
}

export function formatTemperature(
  celsius: number | null,
  unit: TemperatureUnit,
  locale: string
): string {
  if (celsius === null) return MISSING
  const value = unit === 'f' ? (celsius * 9) / 5 + 32 : celsius
  return `${number(value, locale, 1)}${NBSP}°${unit.toUpperCase()}`
}

export function formatWind(kmh: number | null, unit: WindUnit, locale: string): string {
  if (kmh === null) return MISSING
  if (unit === 'ms') return `${number(kmh / KMH_PER_MS, locale, 1)}${NBSP}m/s`
  if (unit === 'mph') return `${number(kmh / KMH_PER_MPH, locale, 0)}${NBSP}mph`
  return `${number(kmh, locale, 0)}${NBSP}km/h`
}

export function formatPrecipitation(mm: number | null, locale: string): string {
  return mm === null ? MISSING : `${number(mm, locale, 1)}${NBSP}mm`
}

export function formatPressure(hpa: number | null, locale: string): string {
  return hpa === null ? MISSING : `${number(hpa, locale, 0)}${NBSP}hPa`
}

export function formatPercent(percent: number | null, locale: string): string {
  if (percent === null) return MISSING
  return new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 }).format(
    percent / 100
  )
}

/** The nearest of the eight compass points for a direction the wind comes from. */
export function compassPoint(degrees: number | null): CompassPoint | null {
  if (degrees === null) return null
  const index = Math.round((((degrees % 360) + 360) % 360) / 45) % 8
  return POINTS[index] ?? null
}
