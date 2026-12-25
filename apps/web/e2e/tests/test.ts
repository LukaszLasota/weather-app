import { type BrowserContext, test as base, expect } from '@playwright/test'

export * from '@playwright/test'

/**
 * Fails a test in which a page did something its Content-Security-Policy
 * refuses (scripts/deploy/htaccess): on the server that would not work either.
 * Also in the contexts a test opens itself. A test that wants a refusal takes
 * it out of `policy`.
 */
export const test = base.extend<{ policy: string[] }>({
  policy: [
    async ({ browser }, use) => {
      const refused: string[] = []
      const watch = (context: BrowserContext) =>
        context.on('console', (message) => {
          if (/Content Security Policy/i.test(message.text())) refused.push(message.text())
        })
      browser.contexts().forEach(watch)
      browser.on('context', watch)
      await use(refused)
      browser.off('context', watch)
      expect(refused).toEqual([])
    },
    { auto: true }
  ]
})
