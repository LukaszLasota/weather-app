import type { BrowserContext, Page } from '@playwright/test'
import { ANSWERS_CACHE, FORGET_ANSWERS, KEPT_AT } from '../../app/utils/kept'
import { expectNoAxeViolations } from './axe'
import { noBackground } from './no-background'
import { clearHttpCache, kept, visit } from './service-worker'
import { signIn, somebody } from './sign-in'
import { expect, test } from './test'

test.use({ serviceWorkers: 'allow' })
test.beforeEach(({ page }) => noBackground(page))
// The normals take a moment at first, and are of no use before that.
test.beforeAll(({ request }) =>
  expect
    .poll(
      async () => {
        const answer = await request.get('/api/climate?lat=50.06143&lon=19.93658')
        return (await answer.json()).normals.status
      },
      { timeout: 25_000 }
    )
    .toBe('ready')
)

const KRAKOW = '/pl/place/3094802-krakow'
const HOUR = 3_600_000

/** Beside old data: when they were fetched. */
const old = (page: Page) => page.getByText(/^Pokazujemy dane z .*\d{1,2}:\d{2}/)
const note = (page: Page) => page.getByRole('alert').filter({ hasText: 'Brak internetu' })

/** The paths of the answers the browser keeps. */
const answers = async (page: Page) =>
  (await kept(page)).map((url) => new URL(url).pathname).filter((path) => path.startsWith('/api'))

/** Waits until everything the page of a place asks for is kept. */
const allKept = (page: Page) =>
  expect
    .poll(async () => new Set(await answers(page)))
    .toEqual(
      new Set([
        '/api/places/3094802',
        '/api/forecast',
        '/api/climate',
        '/api/air',
        '/api/rivers/nearest'
      ])
    )

async function cutOff(page: Page, context: BrowserContext) {
  await clearHttpCache(page)
  await context.setOffline(true)
}

/** Changes when the kept answers were kept. */
const age = (page: Page, hours: number) =>
  page.evaluate(
    async ({ at, name, header }) => {
      const cache = await caches.open(name)
      for (const request of await cache.keys()) {
        const answer = (await cache.match(request))!
        const headers = new Headers(answer.headers)
        headers.set(header, String(at))
        await cache.put(request, new Response(await answer.text(), { headers }))
      }
    },
    { at: Date.now() - hours * HOUR, name: ANSWERS_CACHE, header: KEPT_AT }
  )

test('a place seen once opens without a connection, with the time of its data', async ({
  page,
  context
}) => {
  // The very first visit: the page loads before the service worker is there.
  await visit(page, KRAKOW)
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
  await allKept(page)
  await cutOff(page, context)
  await expect(note(page)).toBeVisible()

  await page.reload()
  await expect(note(page)).toBeVisible()
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
  await expect(old(page)).toBeVisible()
  await expect(
    page.getByText('Nie udało się teraz sprawdzić, czy jest nowszy pomiar.')
  ).toBeVisible()
  // Never "no warnings" from an old list.
  await expect(page.getByText('Nie udało się sprawdzić ostrzeżeń meteorologicznych.')).toBeVisible()
  await expect(page.getByText(/Brak ostrzeżeń/)).toHaveCount(0)
  await expectNoAxeViolations(page)
  // A page of a release that knows nothing of copies must not take one for news.
  const status = () =>
    page.evaluate(async () => (await fetch('/api/places/3094802?lang=pl')).status)
  expect(await status()).toBe(504)

  await context.setOffline(false)
  await expect(note(page)).toHaveCount(0)
  await expect(old(page)).toHaveCount(0)
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
})

test('the planner rates the hours of a forecast that was kept', async ({ page, context }) => {
  await visit(page, KRAKOW)
  await allKept(page)
  await cutOff(page, context)
  await page.goto(`${KRAKOW}/planner/`)
  await expect(page.getByText(/^Pokazujemy prognozę z .*\d{1,2}:\d{2}/)).toBeVisible()
  await page.getByRole('radio', { name: /^Jutro/ }).check()
  const run = page.getByRole('table', { name: 'Bieganie, jutro' })
  await expect(run.getByRole('rowheader').first()).toHaveText('6:00')
  await expectNoAxeViolations(page)
})

test('an answer on its way when the service worker comes is kept as well', async ({
  page,
  context,
  baseURL
}) => {
  await context.addCookies([{ name: 'e2e_slow', value: '/api/forecast', url: baseURL! }])
  await visit(page, KRAKOW)
  await expect.poll(() => answers(page), { timeout: 20_000 }).toContain('/api/forecast')
})

test('a server that says nothing: what was kept, and the new by itself', async ({
  page,
  context,
  baseURL
}) => {
  await visit(page, KRAKOW)
  await allKept(page)
  await clearHttpCache(page)
  await context.addCookies([{ name: 'e2e_silent', value: '/api/forecast', url: baseURL! }])
  await page.reload()
  await expect(old(page)).toBeVisible({ timeout: 12_000 })
  // There is a network, as far as the browser knows.
  await expect(note(page)).toHaveCount(0)
  await context.clearCookies({ name: 'e2e_silent' })
  await expect(old(page)).toHaveCount(0, { timeout: 10_000 })
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
})

test('saved places and their pages open without a connection', async ({ page, context }) => {
  await visit(page, KRAKOW)
  await page.getByRole('button', { name: /Dodaj do moich miejsc/ }).click()
  await page.goto('/pl/')
  const card = page.getByRole('listitem').filter({ hasText: 'Kraków' })
  await expect(card.getByText(/°/).first()).toBeVisible()
  await cutOff(page, context)
  await page.reload()
  await expect(card.getByText(/^Dane z: .*\d{1,2}:\d{2}/)).toBeVisible()
  await expectNoAxeViolations(page)
  await card.getByRole('link').click()
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
  await expect(old(page)).toBeVisible()
})

test('a page goes on without a chart whose code was never loaded', async ({ page, context }) => {
  await visit(page, KRAKOW)
  await allKept(page)
  await page.evaluate(() => caches.delete('assets'))
  await cutOff(page, context)
  await page.goto(`${KRAKOW}/climate/`)
  await expect(page.getByText(/^Dane z .*\d{1,2}:\d{2}/)).toBeVisible()
  await expect(page.getByText('Nie udało się wczytać wykresu.').first()).toBeVisible()
  await page.getByRole('button', { name: 'Pokaż jako tabelę' }).first().click()
  await expect(page.getByRole('table').first()).toBeVisible()
  await expectNoAxeViolations(page)
})

test('answers older than two days are of no use', async ({ page, context }) => {
  await visit(page, KRAKOW)
  await allKept(page)
  await age(page, 49)
  await cutOff(page, context)
  await page.reload()
  await expect(page.getByText('Brak połączenia z serwerem.').first()).toBeVisible()
  await expect(old(page)).toHaveCount(0)
})

test('the browser keeps only so many answers, the newest ones', async ({ page }) => {
  // Another release kept them in another shape.
  await page.addInitScript(() => void caches.open('answers-0'))
  await visit(page)
  await page.evaluate(
    async ({ name, header }) => {
      const cache = await caches.open(name)
      for (let i = 1; i <= 150; i++)
        await cache.put(
          `/api/places/${i}?lang=pl`,
          new Response('{}', { headers: { [header]: String(Date.now()) } })
        )
    },
    { name: ANSWERS_CACHE, header: KEPT_AT }
  )
  expect(await page.evaluate(() => caches.has('answers-0'))).toBe(false)
  await page.goto(KRAKOW)
  await expect.poll(async () => (await answers(page)).length).toBeLessThanOrEqual(140)
  await expect.poll(() => answers(page)).toContain('/api/forecast')
  const left = await answers(page)
  expect(left).toContain('/api/places/150')
  expect(left).not.toContain('/api/places/1')
})

test('the map says that it needs a connection', async ({ page, context }) => {
  await visit(page)
  await cutOff(page, context)
  await page.goto('/pl/map/')
  await expect(page.getByRole('heading', { level: 1, name: 'Mapa' })).toBeVisible()
  await expect(page.getByText('Do jej pokazania potrzebny jest internet.')).toBeVisible()
  // Said once, not for the map and its data apart.
  await expect(page.getByRole('main').getByRole('alert')).toHaveCount(1)
  await expectNoAxeViolations(page)
  await context.setOffline(false)
  await page
    .getByRole('alert')
    .filter({ hasText: 'Nie udało się wczytać mapy' })
    .getByRole('button')
    .click()
  await expect(page.locator('.maplibregl-canvas')).toBeVisible()
})

test('an answer on its way at a sign-out is not kept', async ({ page, context, baseURL }) => {
  await visit(page)
  const [slow, next] = ['/api/places/3094802?lang=pl', '/api/places/3094802?lang=en']
  await context.addCookies([{ name: 'e2e_slow', value: '/api/places/3094802', url: baseURL! }])
  await page.evaluate(
    async ({ slow, next, forget }) => {
      const asking = fetch(slow)
      await new Promise((resolve) => setTimeout(resolve, 300))
      ;(await navigator.serviceWorker.ready).active!.postMessage(forget)
      await (await asking).text()
      await (await fetch(next)).text()
    },
    { slow, next, forget: FORGET_ANSWERS }
  )
  const urls = async () => (await kept(page)).map((url) => url.slice(baseURL!.length))
  await expect.poll(urls).toContain(next)
  expect(await urls()).not.toContain(slow)
})

test('nothing of an account is kept, and signing out clears the places', async ({ page }) => {
  await visit(page)
  await signIn(page, somebody('Ola Offline'))
  await page.goto(KRAKOW)
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
  await allKept(page)
  await page.goto('/pl/account/')
  await page.getByRole('button', { name: 'Wyloguj', exact: true }).click()
  await expect.poll(() => answers(page)).toEqual([])
})
