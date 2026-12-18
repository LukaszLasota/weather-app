import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { runInNewContext } from 'node:vm'
import { describe, expect, it, vi } from 'vitest'
import { pickLocale } from '~/utils/pick-locale'

const html = readFileSync(join(import.meta.dirname, '../public/index.html'), 'utf8')
const script = /<script>([\s\S]*?)<\/script>/.exec(html)?.[1] ?? ''

/** Runs the page's script with a fake browser; returns where it sent the visitor. */
function redirect(
  cookie: string,
  languages: readonly string[],
  search = '',
  hash = ''
): string | undefined {
  const replace = vi.fn<(url: string) => void>()
  runInNewContext(script, {
    document: { cookie },
    navigator: { languages, language: languages[0] },
    location: { replace, search, hash }
  })
  return replace.mock.calls[0]?.[0]
}

describe('the root redirect page (public/index.html)', () => {
  it('has a title, no app scripts and links for visitors without JavaScript', () => {
    expect(html).toContain('<title>WeatherHub</title>')
    expect(html).not.toContain('/_nuxt/')
    expect(html).toMatch(/<noscript>[\s\S]*href="\/pl\/"[\s\S]*href="\/en\/"[\s\S]*<\/noscript>/)
    expect(html).toMatch(/<html lang="en">/)
  })

  it.each([
    ['i18n_redirected=en', ['pl-PL']],
    ['i18n_redirected=pl', ['en-GB']],
    ['', ['pl-PL', 'en']],
    ['', ['en-US', 'pl']],
    ['', ['plx']],
    ['', []],
    ['i18n_redirected=de', ['pl']],
    ['xi18n_redirected=en', ['pl']]
  ] as const)('agrees with pickLocale for cookie %j and languages %j', (cookie, languages) => {
    expect(redirect(cookie, languages)).toBe(`/${pickLocale(cookie, languages)}/`)
  })

  it('falls back to navigator.language when languages is missing', () => {
    const replace = vi.fn<(url: string) => void>()
    runInNewContext(script, {
      document: { cookie: '' },
      navigator: { language: 'pl-PL' },
      location: { replace, search: '', hash: '' }
    })
    expect(replace).toHaveBeenCalledWith('/pl/')
  })

  it('keeps the query and the fragment', () => {
    expect(redirect('', ['pl'], '?q=Krak%C3%B3w', '#today')).toBe('/pl/?q=Krak%C3%B3w#today')
  })
})
