import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')

describe('fonts', () => {
  it('ships only the latin and latin-ext subsets', () => {
    const files = [...read('../app/assets/css/fonts.css').matchAll(/url\('([^']+)'\)/g)].map((m) =>
      m[1]!.split('/').pop()
    )
    expect(files.sort()).toEqual([
      'inter-latin-ext-wght-normal.woff2',
      'inter-latin-wght-normal.woff2',
      'space-grotesk-latin-ext-wght-normal.woff2',
      'space-grotesk-latin-wght-normal.woff2'
    ])
  })

  it('does not load the packages’ own CSS, which declares every subset', () => {
    expect(read('../nuxt.config.ts')).not.toMatch(/['"]@fontsource-variable\/[a-z-]+['"]/)
  })
})
