import { EMAIL_PATTERN, MAX_EMAIL_LENGTH, PASSWORD_LENGTH } from '@weatherhub/shared'
import type { ApiFailure } from './api'
import { failureText } from './failure-text'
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

const REFUSALS = ['session_not_fresh', 'account_mismatch', 'cross_site_request']

/** Refused, so nothing was deleted. After any other failure the account may be gone. */
export const isRefused = ({ kind, code }: ApiFailure): boolean =>
  kind === 'rate_limited' ||
  kind === 'blocked' ||
  kind === 'invalid' ||
  (code !== null && REFUSALS.includes(code))

/** What to tell the user about a failed request about their account. */
export function accountFailureText(failure: ApiFailure, t: Translate): string {
  if (failure.code === 'mail_limited') return t('account.failure.mailLimited')
  if (failure.code === 'too_many_attempts') {
    const wait = retryWaitText(failure.retryAfterSeconds, t)
    return wait ? t('account.failure.attempts', { wait }) : t('account.failure.attemptsSoon')
  }
  if (failure.code === 'push_off') return t('account.failure.pushOff')
  if (failure.code === 'push_failed') return t('account.failure.pushFailed')
  if (failure.code === 'push_unavailable') return t('account.failure.pushUnavailable')
  if (failure.code === 'push_refused') return t('account.failure.pushRefused')
  if (failure.kind === 'unavailable') return t('account.failure.unavailable')
  if (failure.code === 'session_not_fresh') return t('account.failure.notFresh')
  if (failure.code === 'account_mismatch') return t('account.failure.otherAccount')
  if (failure.code === 'last_sign_in_method') return t('account.failure.lastMethod')
  if (failure.code === 'wrong_credentials') return t('account.failure.wrongPassword')
  if (failure.code === 'weak_password') return t('account.failure.weakPassword')
  if (failure.code === 'leaked_password') return t('account.failure.leakedPassword')
  if (failure.code === 'invalid_token') return t('account.failure.link')
  if (failure.kind === 'blocked') return t('account.failure.blocked')
  return failureText(failure, t)
}

/** What is wrong with the address, by the rules of the API. */
export const emailProblem = (email: string, t: Translate): string =>
  EMAIL_PATTERN.test(email) && email.length <= MAX_EMAIL_LENGTH ? '' : t('account.field.emailWrong')

export const requiredProblem = (value: string, t: Translate): string =>
  value.trim() ? '' : t('account.field.required')

/** Spaces count: they can be a password too. */
export const passwordProblem = (password: string, t: Translate): string =>
  password ? '' : t('account.field.required')

/** What is wrong with a password being chosen. */
export function newPasswordProblem(password: string, t: Translate): string {
  const { min, max } = PASSWORD_LENGTH
  if (password.length < min) return t('account.field.passwordShort', { min })
  return password.length > max ? t('account.field.passwordLong', { max }) : ''
}

/**
 * The address a link for confirming belongs to, to show and for password
 * managers. Not checked here: only the API can tell whether the link is ours.
 */
export function emailInToken(token: string): string | null {
  try {
    const part = token.split('.')[1]!.replaceAll('-', '+').replaceAll('_', '/')
    const bytes = Uint8Array.from(atob(part), (char) => char.charCodeAt(0))
    const { email } = JSON.parse(new TextDecoder().decode(bytes)) as { email?: unknown }
    return typeof email === 'string' ? email : null
  } catch {
    return null
  }
}
