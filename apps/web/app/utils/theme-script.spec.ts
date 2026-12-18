import { runInNewContext } from 'node:vm'
import { describe, expect, it } from 'vitest'
import { THEME_SCRIPT } from './theme-script'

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

describe('THEME_SCRIPT', () => {
  it('follows a saved theme', () => {
    expect(run('{"theme":"dark"}')).toEqual(['dark', 'keep'])
    expect(run('{"theme":"light"}', true)).toEqual(['keep'])
  })

  it('follows the system without a saved choice', () => {
    expect(run(null, true)).toEqual(['dark', 'keep'])
    expect(run('{"theme":"system"}', true)).toEqual(['dark', 'keep'])
    expect(run(null, false)).toEqual(['keep'])
  })

  it('follows the system when the saved settings cannot be read', () => {
    expect(run('{not json', true)).toEqual(['dark', 'keep'])
    expect(run(null, true, true)).toEqual(['dark', 'keep'])
    expect(run('null', false)).toEqual(['keep'])
  })
})
