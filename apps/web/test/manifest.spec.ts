import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const PUBLIC = join(import.meta.dirname, '../public')

interface Manifest {
  id: string
  name: string
  short_name: string
  description: string
  lang: string
  start_url: string
  scope: string
  display: string
  background_color: string
  theme_color: string
  icons: { src: string; sizes: string; type: string; purpose?: string }[]
  shortcuts: { name: string; url: string }[]
}
const manifest = (locale: string) =>
  JSON.parse(readFileSync(join(PUBLIC, `manifest.${locale}.webmanifest`), 'utf8')) as Manifest
const messages = (locale: string) =>
  JSON.parse(readFileSync(join(import.meta.dirname, `../i18n/locales/${locale}.json`), 'utf8')) as {
    nav: Record<string, string>
    meta: { description: string }
  }

/** The size a PNG says it has, from its first chunk. */
function sizeOf(file: string) {
  const png = readFileSync(join(PUBLIC, file))
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
}

describe('the manifests of the installed app', () => {
  it.each(['pl', 'en'])('%s: opens in its language, in the words of the site', (locale) => {
    const { lang, start_url, description, shortcuts } = manifest(locale)
    const { nav, meta } = messages(locale)
    expect(lang).toBe(locale)
    expect(start_url).toBe(`/${locale}/`)
    expect(description).toBe(meta.description)
    expect(shortcuts).toEqual([
      { name: nav.dashboard, url: `/${locale}/dashboard/` },
      { name: nav.map, url: `/${locale}/map/` }
    ])
  })

  it('are one app for a phone, whichever language it was installed in', () => {
    const [pl, en] = [manifest('pl'), manifest('en')]
    const own = { lang: '', start_url: '', description: '', shortcuts: [] }
    expect({ ...pl, ...own }).toEqual({ ...en, ...own })
    expect(pl).toMatchObject({ id: '/', scope: '/', display: 'standalone', name: 'WeatherHub' })
  })

  it('name icons that exist, in the sizes they say', () => {
    const { icons } = manifest('pl')
    expect(icons.map(({ sizes, purpose }) => `${sizes} ${purpose}`)).toEqual([
      '192x192 any',
      '512x512 any',
      '512x512 maskable'
    ])
    for (const { src, sizes, type } of icons) {
      expect(type).toBe('image/png')
      expect(sizeOf(src)).toBe(sizes)
    }
    expect(sizeOf('/icons/apple-touch-icon.png')).toBe('180x180')
    expect(sizeOf('/icons/icon-48.png')).toBe('48x48')
    expect(existsSync(join(PUBLIC, 'icons/icon.svg'))).toBe(true)
  })
})
