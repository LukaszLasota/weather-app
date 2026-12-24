import type { SignInError, SignInProvider } from '@weatherhub/shared'
import type { IncomingHttpHeaders } from 'node:http'

export type Language = 'pl' | 'en'

/** Where Better Auth sends people after the provider, both on our own site. */
export interface ReturnPages {
  callbackURL: string
  errorCallbackURL: string
}

export const signInPages = (origin: string, lang: Language): ReturnPages => ({
  callbackURL: `${origin}/${lang}/account/`,
  errorCallbackURL: `${origin}/${lang}/account/sign-in/`
})

export const linkPages = (
  origin: string,
  lang: Language,
  provider: SignInProvider
): ReturnPages => ({
  callbackURL: `${origin}/${lang}/account/?linked=${provider}`,
  errorCallbackURL: `${origin}/${lang}/account/`
})

/**
 * Where Better Auth sends people whose sign-in it cannot tell the start of:
 * the cookie with the language is gone. returnAddress puts a page in its place.
 */
export const unknownPage = (origin: string): string => `${origin}/`

/** The errors of Better Auth, and of a provider, that a person can do something about. */
const ERRORS = new Map<string, SignInError>([
  ['access_denied', 'cancelled'],
  ['account_not_linked', 'email_taken'],
  ['email_does_not_match', 'email_mismatch'],
  ['account_already_linked_to_different_user', 'already_linked'],
  ['state_not_found', 'expired'],
  ['state_mismatch', 'expired'],
  ['state_invalid', 'expired']
])

/**
 * The page to open after the provider, from the redirect Better Auth wants
 * (`null` when it gave none). Never another site, and its error can be any
 * text from the address the person was sent back to, so the page gets one of
 * our own codes instead.
 */
export function returnAddress(
  origin: string,
  redirect: string | null,
  headers: IncomingHttpHeaders,
  unconfirmed = false
): string {
  const target = URL.parse(redirect ?? '')
  const ours = target?.origin === origin ? target : null
  const code = ours ? ours.searchParams.get('error') : 'failed'
  if (ours && code === null) return ours.href
  const page =
    ours && ours.pathname !== '/'
      ? `${origin}${ours.pathname}`
      : signInPages(origin, languageOf(headers)).errorCallbackURL
  const error = unconfirmed ? 'email_not_verified' : (ERRORS.get(code ?? '') ?? 'failed')
  return `${page}?error=${error}`
}

/** The same choice as at the bare root of the site (see pickLocale in the web app). */
function languageOf(headers: IncomingHttpHeaders): Language {
  const saved = /(?:^|;\s*)i18n_redirected=(pl|en)(?:;|$)/.exec(headers.cookie ?? '')?.[1]
  if (saved === 'pl' || saved === 'en') return saved
  return /^pl(?:-|,|;|$)/i.test(headers['accept-language'] ?? '') ? 'pl' : 'en'
}
