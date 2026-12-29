import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Read as plain JSON: an import would go through the i18n message compiler.
const read = (code: string): object =>
  JSON.parse(readFileSync(join(import.meta.dirname, `../i18n/locales/${code}.json`), 'utf8'))
const pl = read('pl')
const en = read('en')

const AREAS = [
  'nav',
  'home',
  'place',
  'search',
  'wait',
  'units',
  'theme',
  'errors',
  'weather',
  'warnings',
  'river',
  'air',
  'sources',
  'footer',
  'install',
  'offline',
  'climate',
  'map',
  'privacy',
  'account',
  'dashboard',
  'planner',
  'meta'
]

/** Every leaf of a messages object as `dotted.key` → value. */
function leaves(messages: object, prefix = ''): Map<string, unknown> {
  const out = new Map<string, unknown>()
  for (const [key, value] of Object.entries(messages)) {
    const path = prefix ? `${prefix}.${key}` : key
    if (value && typeof value === 'object') {
      for (const [k, v] of leaves(value, path)) out.set(k, v)
    } else out.set(path, value)
  }
  return out
}

describe('locale messages', () => {
  const plKeys = leaves(pl)
  const enKeys = leaves(en)

  it('have the same keys in Polish and English', () => {
    expect([...plKeys.keys()].sort()).toEqual([...enKeys.keys()].sort())
  })

  it('have no empty values', () => {
    for (const [key, value] of [...plKeys, ...enKeys]) {
      expect(typeof value === 'string' && value.trim() !== '', key).toBe(true)
    }
  })

  it('start every key with a known area', () => {
    for (const key of Object.keys(pl)) expect(AREAS, key).toContain(key)
  })
})
