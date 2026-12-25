import { test as base, expect } from '@playwright/test'

export * from '@playwright/test'

/**
 * Fails a test in which a page did something its Content-Security-Policy
 * refuses (scripts/deploy/htaccess): on the server that would not work either.
 */
export const test = base.extend<{ policy: undefined }>({
  policy: [
    async ({ context }, use) => {
      const refused: string[] = []
      context.on('console', (message) => {
        if (/Content Security Policy/i.test(message.text())) refused.push(message.text())
      })
      await use(undefined)
      expect(refused).toEqual([])
    },
    { auto: true }
  ]
})
