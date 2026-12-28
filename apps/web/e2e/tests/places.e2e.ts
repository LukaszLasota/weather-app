import type { Page } from '@playwright/test'
import { expect, test } from './test'

const KRAKOW = /\/pl\/place\/3094802-krakow\/?$/

test('search finds a place, opens its forecast and saves it to my places', async ({ page }) => {
  await page.goto('/pl/')
  await page.getByLabel('Szukaj miejsca').fill('Krak')
  await page
    .getByRole('option', { name: /Kraków/ })
    .first()
    .click()

  await expect(page).toHaveURL(KRAKOW)
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()

  await page.getByRole('button', { name: 'Dodaj do moich miejsc' }).click()
  await expect(page.getByRole('button', { name: 'W moich miejscach' })).toBeVisible()

  await page.getByRole('link', { name: 'WeatherHub, strona startowa' }).click()
  const places = page.getByRole('region', { name: 'Twoje miejsca' })
  await expect(places.getByRole('link', { name: /Kraków/ })).toBeVisible()

  // The list stays in this browser.
  await page.reload()
  await expect(places.getByRole('link', { name: /Kraków/ })).toBeVisible()
})

/** Opens the start page as it is before its scripts have come; gives what lets them through. */
async function openAsleep(page: Page) {
  let wake = () => {}
  const awake = new Promise<void>((resolve) => (wake = resolve))
  await page.route('**/_nuxt/*.js', async (route) => {
    await awake
    await route.continue()
  })
  await page.goto('/pl/', { waitUntil: 'commit' })
  return wake
}

test('a search typed before the page came alive is not lost', async ({ page }) => {
  const wake = await openAsleep(page)
  await page.getByLabel('Szukaj miejsca').fill('Krak')
  wake()
  await expect(page.getByRole('option', { name: /Kraków/ }).first()).toBeVisible()
})

test('a search with no match says so', async ({ page }) => {
  await page.goto('/pl/')
  await page.getByLabel('Szukaj miejsca').fill('Xyzzy')
  await expect(
    page.getByRole('status').filter({ hasText: 'Brak wyników dla „Xyzzy”' })
  ).toBeVisible()
})

test.describe('my location', () => {
  test.use({ geolocation: { latitude: 50.0614, longitude: 19.9366 }, permissions: ['geolocation'] })

  test('opens the forecast for the position, named after the nearest town', async ({ page }) => {
    await page.goto('/pl/')
    await page.getByRole('button', { name: 'Moja lokalizacja' }).click()

    await expect(page).toHaveURL(/\/pl\/place\/(@|%40)50\.06(,|%2C)19\.94\/?$/)
    await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()

    // My places get the town, not the position.
    await page.getByRole('button', { name: 'Dodaj do moich miejsc' }).click()
    await expect(page.getByRole('button', { name: 'W moich miejscach' })).toBeVisible()
    await page.getByRole('link', { name: 'WeatherHub, strona startowa' }).click()
    const places = page.getByRole('region', { name: 'Twoje miejsca' })
    await places.getByRole('link', { name: /Kraków/ }).click()
    await expect(page).toHaveURL(KRAKOW)
  })
})

test.describe('my location, before the page came alive', () => {
  test.use({ geolocation: { latitude: 50.0614, longitude: 19.9366 }, permissions: ['geolocation'] })

  /** Counts how often the page asks where the visitor is. */
  async function countAsked(page: Page) {
    let asked = 0
    await page.exposeFunction('countAsked', () => void asked++)
    await page.addInitScript(() => {
      const { geolocation } = navigator
      const ask = geolocation.getCurrentPosition.bind(geolocation)
      geolocation.getCurrentPosition = (...args) => {
        void (window as unknown as { countAsked: () => void }).countAsked()
        ask(...args)
      }
    })
    return () => asked
  }

  test('a tap is answered once the page is alive, and none is made up', async ({ page }) => {
    const asked = await countAsked(page)
    const wake = await openAsleep(page)
    const button = page.getByRole('button', { name: 'Moja lokalizacja' })
    await button.click()
    wake()
    await expect(page).toHaveURL(/\/pl\/place\/(@|%40)50\.06(,|%2C)19\.94\/?$/)
    await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()

    // The start page opened again waits for a tap of its own. Going back is
    // no tap, so the script still keeps the one from before.
    await page.goBack()
    await expect(button).toBeVisible()
    await expect(page.getByText('Pełna prognoza na 16 dni')).toBeVisible()
    await expect(page).toHaveURL(/\/pl\/?$/)
    expect(asked()).toBe(1)
  })

  test('a search typed after the tap goes before it', async ({ page }) => {
    const asked = await countAsked(page)
    const wake = await openAsleep(page)
    await page.getByRole('button', { name: 'Moja lokalizacja' }).click()
    await page.getByLabel('Szukaj miejsca').fill('Krak')
    wake()
    await expect(page.getByRole('option', { name: /Kraków/ }).first()).toBeVisible()
    await expect(page).toHaveURL(/\/pl\/?$/)
    expect(asked()).toBe(0)
  })
})

test.describe('my location, refused by the browser', () => {
  test.use({ permissions: [] })

  test('shows why instead of a page', async ({ page }) => {
    await page.goto('/pl/')
    await page.getByRole('button', { name: 'Moja lokalizacja' }).click()
    await expect(page.getByRole('alert')).toHaveText(/Przeglądarka nie udostępniła lokalizacji/)
    await expect(page).toHaveURL(/\/pl\/$/)
  })
})

test('an unknown place id says the place was not found', async ({ page }) => {
  await page.goto('/pl/place/999999999-nowhere')
  await expect(
    page.getByRole('heading', { level: 1, name: 'Nie znaleziono miejsca' })
  ).toBeVisible()
})

test('after a navigation in the app, focus moves to the new page', async ({ page }) => {
  await page.goto('/pl/')
  await page.getByRole('link', { name: 'Źródła danych' }).first().click()
  await expect(page).toHaveURL(/\/pl\/sources\/?$/)
  await expect(page.locator('#main')).toBeFocused()
})

test('the header keeps its height when "Forecast" appears in it', async ({ page }) => {
  const header = page.getByRole('banner')
  // A desktop window is never as narrow as a phone, and its scrollbar takes room.
  const narrow = test.info().project.name === 'phone' ? [360, 412] : []
  /** The header's height in both languages, from a small phone to a desktop. */
  const heights = async (forecast: number) => {
    const all: Record<string, number> = {}
    for (const [path, name] of [
      ['/pl/', 'Prognoza'],
      ['/en/', 'Forecast']
    ] as const) {
      await page.goto(path)
      await page.waitForLoadState('networkidle')
      await expect(header.getByRole('link', { name })).toHaveCount(forecast)
      for (const width of [...narrow, 640, 700, 767, 768, 820, 1023, 1024, 1280]) {
        await page.setViewportSize({ width, height: 800 })
        all[`${path} ${width}`] = await header.evaluate((e) => e.getBoundingClientRect().height)
      }
    }
    return all
  }
  const before = await heights(0)
  // One row from a tablet up.
  for (const lang of ['/pl/', '/en/']) expect(before[`${lang} 768`]).toBe(before[`${lang} 1280`])
  await page.goto('/pl/place/3094802-krakow')
  await expect(header.getByRole('link', { name: 'Prognoza' })).toBeVisible()
  expect(await heights(1)).toEqual(before)
})
