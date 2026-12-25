import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { expect, type Page } from '@playwright/test'

const AXE = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8')

interface Violation {
  id: string
  help: string
  nodes: { target: unknown[] }[]
}

/** Runs axe-core on the whole page for WCAG 2.1 A and AA and fails on any violation. */
export async function expectNoAxeViolations(page: Page): Promise<void> {
  // Not as a script of the page, which its policy would refuse.
  await page.evaluate(AXE)
  const violations = await page.evaluate(async () => {
    const axe = (window as unknown as { axe: { run: (...args: unknown[]) => Promise<unknown> } })
      .axe
    const result = (await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] }
    })) as { violations: Violation[] }
    return result.violations.map((v) => ({
      id: v.id,
      help: v.help,
      targets: v.nodes.map((n) => n.target.join(' '))
    }))
  })
  expect(violations, JSON.stringify(violations, null, 2)).toEqual([])
}
