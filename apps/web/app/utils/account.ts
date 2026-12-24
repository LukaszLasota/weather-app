import type { ApiFailure } from './api'
import { retryWaitText } from './retry-wait'

type Translate = (key: string, named?: Record<string, unknown>) => string

/** The first letters of the first and the last name; of the address without a name. */
export function initials({ name, email }: { name: string; email: string }): string {
  const words = name.trim().split(/\s+/)
  const ends = words.length > 1 ? [words[0]!, words.at(-1)!] : [words[0] || email]
  return ends
    .map((word) => [...word][0] ?? '')
    .join('')
    .toUpperCase()
}

/** What to tell the user about a failed request about their account. */
export function accountFailureText(failure: ApiFailure, t: Translate): string {
  switch (failure.kind) {
    case 'rate_limited': {
      const wait = retryWaitText(failure.retryAfterSeconds, t)
      return wait
        ? t('account.failure.rateLimited', { wait })
        : t('account.failure.rateLimitedSoon')
    }
    case 'unavailable':
      return t('account.failure.unavailable')
    case 'network':
      return t('account.failure.network')
    case 'blocked':
      return t('account.failure.blocked')
    default:
      return t('account.failure.failed')
  }
}
