import type { Page } from '@playwright/test'

/** Opens a page and waits until the service worker answers for the site. */
export async function visit(page: Page, path = '/pl/') {
  await page.goto(path)
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
}

/** The addresses of everything the browser keeps for the site. */
export const kept = (page: Page) =>
  page.evaluate(async () => {
    const urls: string[] = []
    for (const name of await caches.keys())
      for (const { url } of await (await caches.open(name)).keys()) urls.push(url)
    return urls
  })

/** Without the browser's own memory of answers, which holds some of them for an hour. */
export async function clearHttpCache(page: Page) {
  const session = await page.context().newCDPSession(page)
  await session.send('Network.clearBrowserCache')
  await session.detach()
}
