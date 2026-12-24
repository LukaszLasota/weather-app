import type { ApiFailure } from './api'
import { failureText } from './failure-text'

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
  if (failure.kind === 'unavailable') return t('account.failure.unavailable')
  if (failure.code === 'session_not_fresh') return t('account.failure.notFresh')
  if (failure.code === 'last_sign_in_method') return t('account.failure.lastMethod')
  if (failure.kind === 'blocked') return t('account.failure.blocked')
  return failureText(failure, t)
}
