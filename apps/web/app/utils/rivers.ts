import type { Gauge, GaugeReading, NearestGaugeResponse } from '@weatherhub/shared'

export type RiverTrend = 'rising' | 'falling' | 'steady'

/** Fewer cm than this in a day are no rise or fall: gauges sway by a few. */
export const MOVING_CM = 5
/** The API gives no measurement older than this. */
export const READING_MAX_AGE_MS = 3 * 3_600_000

/** Which way the water goes; null when the change is not known. */
export function riverTrend({ change24h }: GaugeReading): RiverTrend | null {
  if (change24h === null) return null
  if (Math.abs(change24h) < MOVING_CM) return 'steady'
  return change24h > 0 ? 'rising' : 'falling'
}

/** Where the level and the gauge's two marks are on a line of 100%, for the bar on the card. */
export function riverScale(gauge: Gauge, level: number) {
  // The zero of a gauge is a mark of its own, so the water, and the levels, can be below it.
  const from = Math.min(0, level, gauge.warningLevel)
  // Room above the alarm level, so that its mark is not the end of the bar.
  const to = Math.max(gauge.alarmLevel + (gauge.alarmLevel - from) * 0.15, level)
  const at = (cm: number) => Math.round(((cm - from) / (to - from)) * 1000) / 10
  return { level: at(level), warning: at(gauge.warningLevel), alarm: at(gauge.alarmLevel) }
}

/** Whether an answer has the shape the page reads (not, say, an HTML page from a misrouted /api). */
export function isNearestGauge(body: unknown): body is NearestGaugeResponse {
  if (typeof body !== 'object' || body === null || !('gauge' in body)) return false
  const { gauge } = body
  return gauge === null || (typeof gauge === 'object' && 'reading' in gauge)
}
