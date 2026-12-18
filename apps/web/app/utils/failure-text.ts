import type { ApiFailure } from './api'
import { retryWaitText } from './retry-wait'

type Translate = (key: string, named?: Record<string, unknown>) => string

/** What to tell the user about a failed forecast, from the `place.error.*` messages. */
export function failureText(failure: ApiFailure | null, t: Translate): string {
  const kind = failure?.kind
  if (kind === 'rate_limited') {
    const wait = retryWaitText(failure!.retryAfterSeconds, t)
    return wait ? t('place.error.rateLimited', { wait }) : t('place.error.rateLimitedSoon')
  }
  if (kind === 'unavailable') return t('place.error.unavailable')
  if (kind === 'network') return t('place.error.network')
  return t('place.error.failed')
}
