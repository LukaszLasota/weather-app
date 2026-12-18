import { describe, expect, it } from 'vitest'
import { pickLocale } from '~/utils/pick-locale'

describe('pickLocale', () => {
  it.each([
    ['i18n_redirected=en', ['pl-PL'], 'en'],
    ['i18n_redirected=pl', ['en-GB'], 'pl'],
    ['theme=dark; i18n_redirected=pl; other=1', [], 'pl'],
    ['', ['pl-PL', 'en'], 'pl'],
    ['', ['pl'], 'pl'],
    ['', ['PL-pl'], 'pl'],
    ['', ['en-US', 'pl'], 'en'],
    ['', ['plx'], 'en'],
    ['', [], 'en'],
    ['i18n_redirected=de', ['pl'], 'pl'],
    ['xi18n_redirected=en', ['pl'], 'pl']
  ] as const)('cookie %j and languages %j give %s', (cookie, languages, expected) => {
    expect(pickLocale(cookie, languages)).toBe(expected)
  })
})
