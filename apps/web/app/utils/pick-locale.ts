export type AppLocale = 'pl' | 'en'

const COOKIE = /(?:^|;\s*)i18n_redirected=(pl|en)(?:;|$)/

/**
 * The language the bare root sends a visitor to: the saved choice (the
 * i18n_redirected cookie) first, then Polish when the browser's first
 * language is Polish, else English. public/index.html repeats this logic in
 * plain JavaScript; test/root-redirect.spec.ts keeps the two in step, and
 * .htaccess does the same with Accept-Language.
 */
export function pickLocale(cookie: string, languages: readonly string[]): AppLocale {
  const saved = COOKIE.exec(cookie)?.[1]
  if (saved === 'pl' || saved === 'en') return saved
  return /^pl(?:-|$)/i.test(languages[0] ?? '') ? 'pl' : 'en'
}
