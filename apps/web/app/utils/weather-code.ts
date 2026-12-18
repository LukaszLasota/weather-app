/** What the sky does, from a WMO weather code; the description is `weather.<kind>`. */
export type WeatherKind =
  | 'clear'
  | 'clear-night'
  | 'partly-cloudy'
  | 'partly-cloudy-night'
  | 'cloudy'
  | 'fog'
  | 'drizzle'
  | 'rain'
  | 'snow'
  | 'showers'
  | 'thunderstorm'
  | 'unknown'

// WMO 4677 codes as Open-Meteo uses them. Freezing drizzle and rain (56, 57,
// 66, 67) count as drizzle and rain; snow showers (85, 86) as snow.
const KINDS: Record<number, WeatherKind> = {
  0: 'clear',
  1: 'partly-cloudy',
  2: 'partly-cloudy',
  3: 'cloudy',
  45: 'fog',
  48: 'fog',
  51: 'drizzle',
  53: 'drizzle',
  55: 'drizzle',
  56: 'drizzle',
  57: 'drizzle',
  61: 'rain',
  63: 'rain',
  65: 'rain',
  66: 'rain',
  67: 'rain',
  71: 'snow',
  73: 'snow',
  75: 'snow',
  77: 'snow',
  80: 'showers',
  81: 'showers',
  82: 'showers',
  85: 'snow',
  86: 'snow',
  95: 'thunderstorm',
  96: 'thunderstorm',
  99: 'thunderstorm'
}

/**
 * The kind of weather for a code; `isDay: false` gives the night variants of
 * a clear or partly cloudy sky. A missing or unknown code gives 'unknown'.
 */
export function weatherKind(code: number | null, isDay: boolean | null = true): WeatherKind {
  // hasOwnProperty, not Object.hasOwn: the latter is missing before Safari 15.4.
  const known = code !== null && Object.prototype.hasOwnProperty.call(KINDS, code)
  const kind = (known && KINDS[code]) || 'unknown'
  if (isDay !== false) return kind
  if (kind === 'clear') return 'clear-night'
  if (kind === 'partly-cloudy') return 'partly-cloudy-night'
  return kind
}
