import type { BrowserContext, Page } from '@playwright/test'
import { noBackground } from './no-background'
import { signIn, somebody } from './sign-in'
import { expect, test } from './test'

test.use({ serviceWorkers: 'allow' })
test.beforeEach(({ page }) => noBackground(page))

const KRAKOW = '/pl/place/3094802-krakow'

/** Opens a page and waits until the service worker answers for the site. */
async function visit(page: Page, path = '/pl/') {
  await page.goto(path)
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
}

/** The addresses of everything the browser keeps for the site. */
const kept = (page: Page) =>
  page.evaluate(async () => {
    const urls: string[] = []
    for (const name of await caches.keys())
      for (const { url } of await (await caches.open(name)).keys()) urls.push(url)
    return urls
  })

/** The app shell in the copy, with another title than the one on the server. */
const markCopy = (page: Page) =>
  page.evaluate(async () => {
    for (const name of await caches.keys()) {
      const cache = await caches.open(name)
      for (const request of await cache.keys())
        if (request.url.includes('/200.html')) {
          const html = await (await cache.match(request))!.text()
          const headers = { 'content-type': 'text/html' }
          await cache.put(
            request,
            new Response(html.replace('<head>', '<head><meta name="from" content="copy">'), {
              headers
            })
          )
        }
    }
  })
const fromCopy = (page: Page) => page.locator('meta[name="from"]')

test('after one visit any address opens without a connection', async ({ page, context }) => {
  await visit(page)
  await context.setOffline(true)

  // A page never seen here, in the other language.
  await page.goto('/en/privacy/')
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible()
  // The bare address goes to the language used last, as on the server.
  await page.goto('/')
  await expect(page).toHaveURL(/\/en\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()

  // A place says what is wrong, and gets its data once the connection is back.
  await page.goto(KRAKOW)
  await expect(page.getByText('Brak połączenia z serwerem.').first()).toBeVisible()
  await context.setOffline(false)
  await page.getByRole('button', { name: 'Spróbuj ponownie' }).first().click()
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
})

test('with a connection pages come from the server, not from the copy', async ({
  page,
  context
}) => {
  await visit(page)
  await markCopy(page)
  await page.goto(KRAKOW)
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
  await expect(fromCopy(page)).toHaveCount(0)
  await context.setOffline(true)
  await page.reload()
  await expect(fromCopy(page)).toHaveCount(1)
})

test('the copy opens when the server says nothing for long', async ({ page, context, baseURL }) => {
  await visit(page)
  await markCopy(page)
  await context.addCookies([{ name: 'e2e_page', value: 'silent', url: baseURL! }])
  await page.goto(KRAKOW)
  await expect(fromCopy(page)).toHaveCount(1)
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
})

test('signing in works through it, and no answer of the API is kept', async ({ page }) => {
  await visit(page)
  await signIn(page, somebody('Ola Offline'))
  await page.goto(KRAKOW)
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
  const urls = await kept(page)
  expect(urls.length).toBeGreaterThan(20)
  expect(urls.filter((url) => new URL(url).pathname.startsWith('/api'))).toEqual([])
})

test('the API answers for itself, also to a page of its own', async ({ page, context }) => {
  await visit(page)
  await context.setOffline(true)
  // Signing in with Google comes back to such an address: no app shell there.
  for (const path of ['/api/status', '/api?x=1'])
    await expect(page.goto(path)).rejects.toThrow('ERR_INTERNET_DISCONNECTED')
})

test('the map works through it, and its code is kept once used', async ({ page }) => {
  await visit(page)
  const code = async () => (await kept(page)).filter((url) => /WeatherMap|maplibre/.test(url))
  expect(await code()).toEqual([])
  await page.goto('/pl/map/')
  await expect(page.locator('.maplibregl-canvas')).toBeVisible()
  await expect.poll(async () => (await code()).length).toBeGreaterThan(1)
})

test('the rule for an emergency takes it out of the browser, with all it kept', async ({
  page,
  context,
  baseURL
}) => {
  await visit(page)
  await page.goto('/pl/map/')
  const notes = () => page.evaluate(async () => (await indexedDB.databases()).length)
  await expect.poll(notes).toBe(1)
  expect(await kept(page)).not.toEqual([])
  await context.addCookies([{ name: 'e2e_sw', value: 'off', url: baseURL! }])
  await page.reload()
  await expect
    .poll(
      () =>
        page.evaluate(async () => [
          (await navigator.serviceWorker.getRegistrations()).length,
          (await caches.keys()).length,
          (await indexedDB.databases()).length
        ]),
      // The browser looks for a new file in its own time.
      { timeout: 15_000 }
    )
    .toEqual([0, 0, 0])
  // The site goes on without it.
  await page.goto(KRAKOW)
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
  expect(await page.evaluate(() => navigator.serviceWorker.controller)).toBeNull()
})

/** What Chromium has against installing the site. */
async function problems(page: Page, context: BrowserContext) {
  const session = await context.newCDPSession(page)
  const { installabilityErrors } = await session.send('Page.getInstallabilityErrors')
  // The windows of the tests are private ones.
  return installabilityErrors.map(({ errorId }) => errorId).filter((id) => id !== 'in-incognito')
}

test('the browser can install the site, in the language of the page', async ({ page, context }) => {
  for (const locale of ['pl', 'en']) {
    await visit(page, `/${locale}/`)
    await expect(page.locator('link[rel="manifest"]')).toHaveAttribute(
      'href',
      `/manifest.${locale}.webmanifest`
    )
    expect(await problems(page, context)).toEqual([])
  }
})
