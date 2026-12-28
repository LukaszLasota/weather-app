import { type Page, expect, test } from './test'
import { expectNoAxeViolations } from './axe'
import { expectSaved, signIn, somebody } from './sign-in'

const place = (
  id: number,
  name: string,
  latitude: number,
  longitude: number,
  country = 'Polska'
) => ({
  id,
  names: { pl: name, en: name },
  admin1: null,
  country,
  latitude,
  longitude
})
const KRAKOW = place(3094802, 'Kraków', 50.06143, 19.93658)
const MIELEC = place(3091300, 'Mielec', 50.28708, 21.42414)

type Tile = [kind: string, size: 'small' | 'wide', place: typeof KRAKOW]
/** All eight kinds, in both sizes. */
const ALL: Tile[] = [
  ['now', 'small', KRAKOW],
  ['normal', 'small', KRAKOW],
  ['hours', 'wide', KRAKOW],
  ['days', 'wide', KRAKOW],
  ['air', 'small', MIELEC],
  ['warnings', 'small', KRAKOW],
  ['river', 'wide', KRAKOW],
  ['climate', 'wide', KRAKOW]
]

/** This browser with something kept from before, unless the page has changed it since. */
const keep = (page: Page, key: string, value: unknown) =>
  page.addInitScript(
    ([name, text]) => localStorage.getItem(name!) ?? localStorage.setItem(name!, text!),
    [key, JSON.stringify(value)]
  )
const keepTiles = (page: Page, tiles: Tile[]) =>
  keep(page, 'weatherhub:dashboard:v1', {
    owner: null,
    tiles: tiles.map(([kind, size, of]) => ({ kind, size, place: of })),
    shared: null
  })

const board = (page: Page) => page.getByRole('list', { name: 'Kafelki' })
const tile = (page: Page, name: string | RegExp) =>
  board(page)
    .locator('> li')
    .filter({ has: page.getByRole('heading', { name }) })
const settled = (page: Page) =>
  expect(page.locator('main [aria-busy="true"]:visible')).toHaveCount(0)

test('both languages are built, with the heading in the page itself', async ({ request }) => {
  for (const [path, title] of [
    ['/pl/dashboard/', 'Pulpit'],
    ['/en/dashboard/', 'Dashboard']
  ] as const) {
    const html = await (await request.get(path)).text()
    expect(html).toMatch(new RegExp(`<h1[^>]*>\\s*${title}\\s*</h1>`))
  }
})

test('a first visit without a place leads to the search', async ({ page }) => {
  await page.goto('/pl/dashboard/')
  await expect(page.getByRole('heading', { name: 'Ułóż własny pulpit' })).toBeVisible()
  await expect(page.locator('main [aria-busy="true"]:visible')).toHaveCount(0)
  await page.getByRole('link', { name: 'Wyszukaj miejsce' }).click()
  await expect(page.getByLabel('Szukaj miejsca')).toBeVisible()
})

test('a ready layout for the place seen last fills in and stays', async ({ page }) => {
  await page.goto('/pl/place/3094802-krakow')
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
  await page.goto('/pl/dashboard/')
  await page.getByRole('button', { name: 'Zacznij od gotowego układu: Kraków' }).click()
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(board(page).locator('> li')).toHaveCount(6)
  await settled(page)
  await expect(page.getByText('6 z 12 kafelków · układ zapisany w tej przeglądarce')).toBeVisible()

  await page.reload()
  await expect(board(page).locator('> li')).toHaveCount(6)
  await settled(page)
  await expect(page.getByRole('heading', { name: 'Ułóż własny pulpit' })).toHaveCount(0)
  await tile(page, /^Teraz/)
    .getByRole('link')
    .click()
  await expect(page).toHaveURL(/\/pl\/place\/3094802-krakow\/?$/)
})

test('one source down takes only its own tiles', async ({ page }) => {
  await keepTiles(page, ALL)
  let down = true
  await page.route('**/api/air?*', (route) =>
    down
      ? route.fulfill({ status: 503, json: { statusCode: 503, error: 'source_unavailable' } })
      : route.continue()
  )
  await page.goto('/pl/dashboard/')
  const air = tile(page, /^Powietrze/)
  await expect(air.getByText(/nie odpowiada/)).toBeVisible()
  await settled(page)
  await expect(page.getByRole('button', { name: 'Spróbuj ponownie' })).toHaveCount(1)
  down = false
  await air.getByRole('button', { name: 'Spróbuj ponownie' }).click()
  await expect(air.getByText(/indeks europejski/i)).toBeVisible()
})

test('an open page moves on after midnight, asking for the new day', async ({ page }) => {
  await page.clock.install()
  await keepTiles(page, [['days', 'small', KRAKOW]])
  await page.goto('/pl/dashboard/')
  await settled(page)
  const days = tile(page, /^Kilka dni/).getByRole('listitem')
  await expect(days.first()).toContainText('Dziś')
  const tomorrow = (await days.nth(1).textContent())!
  const asked = page.waitForRequest('**/api/forecast?*')
  await page.clock.fastForward('24:00:00')
  await asked
  // The same day, now called today.
  const range = tomorrow.match(/-?−?\d+°/g)!.slice(-2)
  await expect(days.first()).toContainText('Dziś')
  await expect(days.first()).toContainText(range[0]!)
  await expect(days.first()).toContainText(range[1]!)
})

test('nothing moves while the tiles fill in', async ({ page }) => {
  await keepTiles(page, ALL)
  await page.addInitScript(() => {
    const shifts = window as unknown as { cls: number }
    shifts.cls = 0
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries() as (PerformanceEntry & {
        value: number
        hadRecentInput: boolean
      })[])
        if (!entry.hadRecentInput) shifts.cls += entry.value
    }).observe({ type: 'layout-shift', buffered: true })
  })
  await page.goto('/pl/dashboard/')
  await settled(page)
  expect(await page.evaluate(() => (window as unknown as { cls: number }).cls)).toBeLessThan(0.05)
})

test('fits in 320 px, and on a phone with text at 200%', async ({ page }) => {
  const sideways = () =>
    page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement
      return scrollWidth - clientWidth
    })
  await keepTiles(page, ALL)
  await page.setViewportSize({ width: 320, height: 800 })
  await page.goto('/pl/dashboard/')
  await settled(page)
  await expect.poll(sideways).toBeLessThanOrEqual(0)
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await expect.poll(sideways).toBeLessThanOrEqual(0)
})

for (const scheme of ['light', 'dark'] as const)
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme })

    test('all the tiles have no WCAG 2.1 AA violations', async ({ page }) => {
      await keepTiles(page, ALL)
      await page.goto('/pl/dashboard/')
      await settled(page)
      await expectNoAxeViolations(page)
    })
  })

test('a layout made by a guest goes to the account and to another device', async ({
  page,
  browser
}) => {
  const person = somebody('Jan Kowalski')
  await keepTiles(page, ALL.slice(0, 2))
  await page.goto('/pl/dashboard/')
  await expect(board(page).locator('> li')).toHaveCount(2)
  await signIn(page, person)
  await page.goto('/pl/dashboard/')
  await expect(page.getByText('2 z 12 kafelków · układ zapisany na Twoim koncie')).toBeVisible()

  const context = await browser.newContext()
  const other = await context.newPage()
  await signIn(other, person)
  await other.goto('/pl/dashboard/')
  await expect(board(other).locator('> li')).toHaveCount(2)
  await expectSaved(other)
  await context.close()
})
