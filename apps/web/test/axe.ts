import axe from 'axe-core'
import { expect } from 'vitest'

/**
 * Fails with the list of axe-core violations inside `element`. Colour
 * contrast is left to app/utils/contrast.spec.ts: happy-dom computes no
 * styles, so axe cannot measure it here. `isolated` is for a component
 * mounted without the layout: the landmark rule (region) does not apply.
 */
export async function expectNoAxeViolations(
  element: Element,
  { isolated = false }: { isolated?: boolean } = {}
): Promise<void> {
  const result = await axe.run(element, {
    rules: {
      'color-contrast': { enabled: false },
      // A component mounted on its own sits outside the layout's landmarks.
      ...(isolated ? { region: { enabled: false } } : {})
    },
    resultTypes: ['violations']
  })
  const violations = result.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).join(' | ')}`
  )
  expect(violations).toEqual([])
}
