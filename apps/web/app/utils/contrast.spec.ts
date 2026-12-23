import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { contrastRatio } from './contrast'

const css = readFileSync(join(import.meta.dirname, '../assets/css/tokens.css'), 'utf8')

/** The --wh-* colours of one block of tokens.css (`:root` or `.dark`). */
function tokens(selector: string): Record<string, string> {
  const block = new RegExp(`${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`).exec(css)?.[1]
  if (!block) throw new Error(`no ${selector} block in tokens.css`)
  return Object.fromEntries(
    [...block.matchAll(/--wh-([a-z-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1], m[2]])
  )
}

// Text on its backgrounds: 4.5:1 (WCAG 2.1 AA, 1.4.3).
const TEXT_PAIRS = [
  ['text', 'bg'],
  ['text', 'surface'],
  ['muted', 'bg'],
  ['muted', 'surface'],
  ['accent', 'surface'],
  ['accent', 'bg'],
  ['accent', 'accent-soft'],
  ['on-accent', 'accent'],
  ['warm', 'warm-soft'],
  // The map markers' colours, from freezing to hot.
  ['text', 'accent-soft'],
  ['text', 'warm-soft'],
  ['on-accent', 'warm'],
  ['warning-text', 'warning-bg'],
  ['severe-text', 'severe-bg'],
  ['error-text', 'error-bg'],
  ['text', 'info-bg']
] as const

// Borders of inputs and focus rings: 3:1 (1.4.11).
const UI_PAIRS = [
  ['input-border', 'surface'],
  ['input-border', 'bg'],
  ['warm', 'surface'],
  ['focus', 'surface'],
  ['focus', 'bg']
] as const

describe('contrastRatio', () => {
  it('follows the WCAG formula', () => {
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5)
    expect(contrastRatio('#FFFFFF', '#FFFFFF')).toBe(1)
    expect(contrastRatio('#767676', '#FFFFFF')).toBeCloseTo(4.54, 2)
  })
})

describe.each([':root', '.dark'])('tokens.css %s', (selector) => {
  const colors = tokens(selector)

  it.each(TEXT_PAIRS)('%s on %s reaches 4.5:1', (fg, bg) => {
    expect(colors[fg], fg).toBeDefined()
    expect(colors[bg], bg).toBeDefined()
    expect(contrastRatio(colors[fg]!, colors[bg]!)).toBeGreaterThanOrEqual(4.5)
  })

  it.each(UI_PAIRS)('%s on %s reaches 3:1', (fg, bg) => {
    expect(contrastRatio(colors[fg]!, colors[bg]!)).toBeGreaterThanOrEqual(3)
  })
})
