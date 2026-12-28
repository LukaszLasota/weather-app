import { runInNewContext } from 'node:vm'
import { expect, it } from 'vitest'
import { EARLY_TAP_SCRIPT } from './early-tap'

/** The script in a fake page: `fire` sends an event, `kept` is the tap it keeps. */
function page() {
  const listeners: Record<string, (event: { target: unknown }) => void> = {}
  const window: { earlyTap?: unknown } = {}
  runInNewContext(EARLY_TAP_SCRIPT, {
    window,
    addEventListener: (type: string, listener: (event: { target: unknown }) => void) =>
      (listeners[type] = listener)
  })
  return {
    fire: (type: string, target: unknown = {}) => listeners[type]!({ target }),
    kept: () => window.earlyTap ?? null
  }
}
const button = { name: 'my location' }
/** An element inside the button (its icon), and one that is in none. */
const inside = { closest: (query: string) => (query === '[data-early-tap]' ? button : null) }
const elsewhere = { closest: () => null }

it('keeps a tap on the button, also on its icon', () => {
  const { fire, kept } = page()
  expect(kept()).toBeNull()
  fire('click', inside)
  expect(kept()).toBe(button)
})

it.each([
  ['a tap elsewhere', 'click', elsewhere],
  ['a tap on what is no element', 'click', {}],
  ['typing', 'input', elsewhere]
])('%s takes it back', (_, type, target) => {
  const { fire, kept } = page()
  fire('click', inside)
  fire(type, target)
  expect(kept()).toBeNull()
})
