/** A measurement from later than this from now is from no clock we know: it is none. */
const CLOCK_TOLERANCE_MS = 15 * 60_000

export const fromFuture = (at: number, now: number): boolean => at > now + CLOCK_TOLERANCE_MS

/** Whether something measured at `at` still says something of `now`. */
export const isCurrent = (at: number, now: number, maxAgeMs: number): boolean =>
  !fromFuture(at, now) && now - at <= maxAgeMs

/** Until when a copy of an answer with these readings may be kept; Infinity without any. */
export const readingsHoldUntil = (
  readings: ({ measuredAt: string } | null | undefined)[],
  maxAgeMs: number
): number =>
  Math.min(...readings.flatMap((reading) => (reading ? [Date.parse(reading.measuredAt)] : []))) +
  maxAgeMs
