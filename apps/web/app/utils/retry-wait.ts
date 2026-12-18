export interface RetryWait {
  unit: 'seconds' | 'minutes' | 'hours'
  n: number
}

/**
 * How long to wait after a 429, rounded up to a unit people read easily:
 * seconds up to 90, then minutes below an hour and a half, then hours (an
 * hourly limit can ask for 3540 s). Null without a usable Retry-After.
 */
export function retryWait(seconds: number | null): RetryWait | null {
  if (seconds === null || !Number.isFinite(seconds) || seconds <= 0) return null
  if (seconds <= 90) return { unit: 'seconds', n: Math.ceil(seconds) }
  if (seconds < 5400) return { unit: 'minutes', n: Math.ceil(seconds / 60) }
  return { unit: 'hours', n: Math.ceil(seconds / 3600) }
}

type Translate = (key: string, named: Record<string, unknown>) => string

/** The wait as words ("59 min"), from the `wait.*` messages; null as retryWait. */
export function retryWaitText(seconds: number | null, t: Translate): string | null {
  const wait = retryWait(seconds)
  return wait ? t(`wait.${wait.unit}`, { n: wait.n }) : null
}
