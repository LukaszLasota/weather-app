import type { AirResponse } from '@weatherhub/shared'

/** The API gives no index measured longer ago. */
export const INDEX_MAX_AGE_MS = 4 * 3_600_000

/** The bands of the European index, each up to its number; above the last one, `extreme`. */
const BANDS = [
  [20, 'good'],
  [40, 'fair'],
  [60, 'moderate'],
  [80, 'poor'],
  [100, 'veryPoor']
] as const
export type AirBand = (typeof BANDS)[number][1] | 'extreme'

/** The word for a value of the European index (`air.european.*`). */
export const airBand = (index: number): AirBand =>
  BANDS.find(([upTo]) => index <= upTo)?.[1] ?? 'extreme'

const CALM = 'border-info-border bg-info-bg text-text'
const WARNING = 'border-warning-border bg-warning-bg text-warning-text'
const SEVERE = 'border-severe-border bg-severe-bg text-severe-text'
const BAD = 'border-error-border bg-error-bg text-error-text'

/** The same four colours as the warnings; the word always goes with them. */
export const BAND_CLASS: Record<AirBand, string> = {
  good: CALM,
  fair: CALM,
  moderate: WARNING,
  poor: SEVERE,
  veryPoor: BAD,
  extreme: BAD
}

/** What the model gives, the dust first (`air.pollutant.*`). */
export const POLLUTANTS = ['pm25', 'pm10', 'no2', 'o3'] as const

/** The Polish index by its number, 0 to 5: its word (`air.polish.*`) and colour. */
export const POLISH_INDEX = [
  { word: 'veryGood', color: CALM },
  { word: 'good', color: CALM },
  { word: 'moderate', color: WARNING },
  { word: 'sufficient', color: SEVERE },
  { word: 'bad', color: BAD },
  { word: 'veryBad', color: BAD }
] as const

/** Whether an answer has the shape the page reads (not, say, an HTML page from a misrouted /api). */
export function isAir(body: unknown): body is AirResponse {
  if (typeof body !== 'object' || body === null || !('model' in body) || !('station' in body))
    return false
  return typeof body.model === 'object' && typeof body.station === 'object'
}
