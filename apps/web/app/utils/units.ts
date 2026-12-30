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

/** A whole number of degrees without the scale letter, for tight columns: "−4°" is "-4°". */
export function formatDegrees(
  celsius: number | null,
  unit: TemperatureUnit,
  locale: string
): string {
  return missing(celsius) ? MISSING : `${temperatureNumber(celsius, unit, locale)}°`
}

/** The same without the sign of a degree, where the unit stands above a column. */
export function temperatureNumber(
  celsius: number | null,
  unit: TemperatureUnit,
  locale: string
): string {
  if (missing(celsius)) return MISSING
  return number(unit === 'f' ? (celsius * 9) / 5 + 32 : celsius, locale, 0)
}

/**
 * A difference of temperatures, signed ("+5,7 °C", "-0,4 °F") or as a size
 * ("2,6 °C" warmer). A difference converts without the 32° offset.
 */
export function formatTemperatureDelta(
  celsius: number | null,
  unit: TemperatureUnit,
  locale: string,
  { signed = true, digits = 1 } = {}
): string {
  if (missing(celsius)) return MISSING
  const value = unit === 'f' ? (celsius * 9) / 5 : celsius
  const text = number(signed ? value : Math.abs(value), locale, digits)
  const plain = !signed || /^[0.,]+$/.test(text) || text.startsWith('-')
  const sign = plain ? '' : '+'
  return `${sign}${text}${NBSP}°${unit.toUpperCase()}`
}

/** Fresh snow in centimetres. */
export function formatSnow(cm: number | null, locale: string): string {
  return missing(cm) ? MISSING : `${number(cm, locale, 1)}${NBSP}cm`
}

/** The level of a river gauge: whole centimetres. */
export function formatLevel(cm: number | null, locale: string): string {
  return missing(cm) ? MISSING : `${number(cm, locale, 0, false)}${NBSP}cm`
}

/** A change of level with its sign: "+3 cm", "-2 cm", "0 cm". */
export function formatLevelChange(cm: number | null, locale: string): string {
  return `${cm !== null && cm > 0 ? '+' : ''}${formatLevel(cm, locale)}`
}

/** An amount in the air: "7,8 µg/m³", from 10 up without the fraction. */
export function formatConcentration(value: number | null, locale: string): string {
  return missing(value) ? MISSING : `${number(value, locale, value < 10 ? 1 : 0)}${NBSP}µg/m³`
}

/** A number without a unit, rounded to a whole one. */
export function formatWhole(value: number | null, locale: string): string {
  return missing(value) ? MISSING : number(value, locale, 0)
}

/** A number without a unit, with one decimal place at most. */
export function formatDecimal(value: number | null, locale: string): string {
  return missing(value) ? MISSING : number(value, locale, 1)
}

/** "1,2 km", from 10 km up without the fraction. */
export function formatDistance(km: number | null, locale: string): string {
  return missing(km) ? MISSING : `${number(km, locale, km < 10 ? 1 : 0)}${NBSP}km`
}

/** "50,06° N, 19,94° E": two decimal places, as a place address keeps them. */
export function formatCoordinates(lat: number, lon: number, locale: string): string {
  const part = (value: number, positive: string, negative: string) => {
    // The hemisphere of the shown value: -0.004 prints as 0, not "0° W".
    const shown = Number(value.toFixed(2))
    return `${number(Math.abs(shown), locale, 2)}°${NBSP}${shown < 0 ? negative : positive}`
  }
  return `${part(lat, 'N', 'S')}, ${part(lon, 'E', 'W')}`
}

const WIND_SYMBOL: Record<WindUnit, string> = { kmh: 'km/h', ms: 'm/s', mph: 'mph' }

export function formatWind(kmh: number | null, unit: WindUnit, locale: string): string {
  if (missing(kmh)) return MISSING
  return `${windNumber(kmh, unit, locale)}${NBSP}${WIND_SYMBOL[unit]}`
}

/** The speed without its unit, where that stands above a column. */
export function windNumber(kmh: number | null, unit: WindUnit, locale: string): string {
  if (missing(kmh)) return MISSING
  if (unit === 'ms') return number(kmh / KMH_PER_MS, locale, 1)
  return number(unit === 'mph' ? kmh / KMH_PER_MPH : kmh, locale, 0)
}

/** As the page shows it, to 0.1 mm: 0.03 mm is none. */
export const shownMm = (mm: number) => Math.round(mm * 10) / 10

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
