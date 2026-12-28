import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { DASHBOARD_HINT_SCRIPT, NOW_HINT_SCRIPT, THEME_SCRIPT } from './theme-script'

/** Runs the head script with a fake browser; returns the classes on <html>. */
function run(stored: string | null, prefersDark = false, failStorage = false): string[] {
  const classes = new Set<string>(['keep'])
  runInNewContext(THEME_SCRIPT, {
    localStorage: {
      getItem: (key: string) => {
        if (failStorage) throw new Error('denied')
        return key === 'weatherhub:settings:v1' ? stored : null
      }
    },
    matchMedia: (query: string) => ({
      matches: query === '(prefers-color-scheme: dark)' && prefersDark
    }),
    document: {
      documentElement: {
        classList: {
          toggle: (name: string, on: boolean) => (on ? classes.add(name) : classes.delete(name))
        }
      }
    }
  })
  return [...classes].sort()
}

const saved = (theme: string, temperatureUnit = 'c', windUnit = 'kmh') =>
  JSON.stringify({ temperatureUnit, windUnit, theme })

describe('THEME_SCRIPT', () => {
  it('follows a saved theme', () => {
    expect(run(saved('dark'))).toEqual(['dark', 'keep'])
    expect(run(saved('light', 'f', 'mph'), true)).toEqual(['keep'])
  })

  it('ignores a saved theme the settings store would reject', () => {
    // The store falls back to "system" for these, so the script must too.
    expect(run('{"theme":"dark"}')).toEqual(['keep'])
    expect(run(saved('dark', 'k'))).toEqual(['keep'])
    expect(run(saved('light', 'c', 'knots'), true)).toEqual(['dark', 'keep'])
  })

  it('follows the system without a saved choice', () => {
    expect(run(null, true)).toEqual(['dark', 'keep'])
    expect(run(saved('system'), true)).toEqual(['dark', 'keep'])
    expect(run(null, false)).toEqual(['keep'])
  })

  it('follows the system when the saved settings cannot be read', () => {
    expect(run('{not json', true)).toEqual(['dark', 'keep'])
    expect(run(null, true, true)).toEqual(['dark', 'keep'])
    expect(run('null', false)).toEqual(['keep'])
  })
})

/** Whether a script of the page's head has marked the page. */
const marks =
  (script: string, mark: string) =>
  (stored: Record<string, string>, failStorage = false): boolean => {
    const attributes = new Set<string>()
    runInNewContext(script, {
      localStorage: {
        getItem: (key: string) => {
          if (failStorage) throw new Error('denied')
          return stored[key] ?? null
        }
      },
      document: { documentElement: { setAttribute: (name: string) => attributes.add(name) } }
    })
    return attributes.has(mark)
  }

describe('NOW_HINT_SCRIPT', () => {
  const hint = marks(NOW_HINT_SCRIPT, 'data-now')

  it('marks the page when a place is saved or was viewed', () => {
    expect(hint({ 'weatherhub:places:v1': '[{"id":1}]' })).toBe(true)
    expect(hint({ 'weatherhub:last-place:v2': '{"slug":"1"}' })).toBe(true)
  })

  it('leaves it alone otherwise, also when storage fails', () => {
    expect(hint({})).toBe(false)
    expect(hint({ 'weatherhub:places:v1': '[]' })).toBe(false)
    expect(hint({ 'weatherhub:places:v1': '{not json' })).toBe(false)
    expect(hint({ 'weatherhub:places:v1': '[{"id":1}]' }, true)).toBe(false)
    // Corrupted values the store would reject: no room held for nothing.
    expect(hint({ 'weatherhub:places:v1': '"abc"' })).toBe(false)
    expect(hint({ 'weatherhub:places:v1': '[1,null,{"id":"1"}]' })).toBe(false)
    expect(hint({ 'weatherhub:last-place:v2': '[]' })).toBe(false)
    expect(hint({ 'weatherhub:last-place:v2': '{"name":"A"}' })).toBe(false)
  })
})

describe('DASHBOARD_HINT_SCRIPT', () => {
  const hint = marks(DASHBOARD_HINT_SCRIPT, 'data-dashboard')

  it('marks the page with tiles here, or perhaps in the account', () => {
    expect(hint({ 'weatherhub:dashboard:v1': '{"tiles":[{}]}' })).toBe(true)
    expect(hint({ 'weatherhub:account:v1': '{"id":"a","copy":null}' })).toBe(true)
  })

  it('leaves it alone otherwise, also when storage fails', () => {
    expect(hint({})).toBe(false)
    expect(hint({ 'weatherhub:dashboard:v1': '{"tiles":[]}' })).toBe(false)
    expect(hint({ 'weatherhub:dashboard:v1': '{"tiles":null}' })).toBe(false)
    expect(hint({ 'weatherhub:dashboard:v1': '{not json' })).toBe(false)
    expect(hint({ 'weatherhub:account:v1': '{"id":null}' })).toBe(false)
    expect(hint({ 'weatherhub:account:v1': '{"id":"a"}' }, true)).toBe(false)
  })
})
