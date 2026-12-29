import { type Locator, type Page, expect, test } from './test'
import { expectNoAxeViolations } from './axe'
import { signIn, somebody } from './sign-in'

const PAGES = [
  '/pl/',
  '/en/',
  '/pl/place/3094802-krakow',
  '/en/place/3094802-krakow',
  '/pl/place/3094802-krakow/climate',
  '/en/place/3094802-krakow/climate',
  '/pl/place/3094802-krakow/planner',
  '/en/place/3094802-krakow/planner',
  '/pl/planner',
  '/en/planner',
  '/pl/climate',
  '/en/climate',
  '/pl/climate/compare?a=3094802&b=3099434',
  '/en/climate/compare',
  '/pl/map',
  '/en/map',
  // With the panel of a picked point and its pin.
  '/en/map?at=50.06,19.94',
  '/pl/map?layer=warnings',
  '/en/map?layer=air',
  '/pl/map?layer=rivers',
  '/pl/dashboard',
  '/en/dashboard',
  '/pl/sources',
  '/en/sources',
  '/pl/privacy',
  '/en/privacy',
  '/pl/account/sign-in',
  '/en/account/sign-in?error=email_taken',
  '/pl/account/sign-up',
  '/en/account/forgot',
  '/pl/account/confirm#token=x',
  '/en/account/new-password#token=x',
  '/pl/account',
  '/en/account',
  '/pl/place/999999999-nowhere'
]

/** The map's background comes from another service: here it is empty, with its credits. */
const MAP_STYLE = {
  version: 8,
  sources: {
    openmaptiles: {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
      attribution:
        '<a href="https://openfreemap.org">OpenFreeMap</a> <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }
  },
  layers: [
    { id: 'background', type: 'background', paint: { 'background-color': '#ddd' } },
    { id: 'water', type: 'fill', source: 'openmaptiles' }
  ]
}

/** Nothing makes the page scroll sideways at 320 px, nor on a phone with text at 200%. */
async function expectReflow(page: Page) {
  const sideways = () =>
    page.evaluate(() => {
      const { scrollWidth, clientWidth } = document.documentElement
      return scrollWidth - clientWidth
    })
  await page.setViewportSize({ width: 320, height: 800 })
  await expect.poll(sideways, '320 px').toBe(0)
  await page.setViewportSize({ width: 390, height: 844 })
  // Not a <style>, which the policy of the pages refuses.
  await page.evaluate(() => (document.documentElement.style.fontSize = '200%'))
  await expect.poll(sideways, 'text at 200%').toBe(0)
}

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme })

    for (const path of PAGES)
      test(`${path} has no WCAG 2.1 AA violations`, async ({ page }) => {
        await page.route('https://tiles.openfreemap.org/**', (route) =>
          route.fulfill({ json: MAP_STYLE })
        )
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        // Charts and data load after the page: check what the visitor ends up with.
        // (Kraków's climate shows the NASA POWER stand-in or, once its ERA5 cell
        // is ready during the run, the ERA5 normal; both must pass.)
        await page.waitForLoadState('networkidle')
        if (path.includes('?at=')) {
          await expect(
            page.getByRole('link', { name: 'Forecast for this place: Kraków' })
          ).toBeVisible()
          await expect(page.getByRole('img', { name: 'The chosen place' })).toBeVisible()
        }
        if (path.includes('?layer=')) {
          // The layer's own list or table, with something in it.
          await expect(page.getByRole('list', { name: /Legenda|Legend/ })).toBeVisible()
          await expect(page.locator('main tbody button, main summary').first()).toBeVisible()
        } else if (path.includes('/map')) {
          await expect(page.getByRole('table')).toBeVisible()
          await expect(page.getByRole('slider')).toBeVisible()
          await expect(page.getByRole('button', { name: /Warszawa|Warsaw/ })).toBeVisible()
        }
        await expectNoAxeViolations(page)
        // The same in both themes and on both screens: once is enough.
        if (scheme === 'light' && test.info().project.name === 'phone') await expectReflow(page)
      })
  })
}

test('a long temperature stays on one line at the normal text size', async ({ page }) => {
  test.skip(test.info().project.name !== 'desktop', 'sets its own widths')
  await page.route('**/api/forecast?*', async (route) => {
    const response = await route.fetch()
    const forecast = await response.json()
    forecast.current.temperature = -24.6
    await route.fulfill({ response, json: forecast })
  })
  await page.goto('/pl/place/3094802-krakow')
  const temperature = page.getByText('-24,6 °C', { exact: true })
  await expect(temperature).toBeVisible()
  // The card's narrowest, and the widths where the details stand beside it.
  for (const width of [320, 768, 1080]) {
    await page.setViewportSize({ width, height: 800 })
    const lines = () =>
      temperature.evaluate((element) =>
        Math.round(element.clientHeight / parseFloat(getComputedStyle(element).lineHeight))
      )
    await expect.poll(lines, `${width} px`).toBe(1)
  }
})

test('a place that is still loading fits a phone with text at 200%', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'about a phone only')
  await page.route('**/api/**', () => {
    // Never answered: the placeholders stay.
  })
  await page.goto('/pl/place/3094802-krakow')
  await expect(page.getByRole('heading', { name: 'Stan wody w pobliżu' })).toBeVisible()
  await expectReflow(page)
})

test('the start page with a saved place, and the units menu, fit a phone with text at 200%', async ({
  page
}) => {
  test.skip(test.info().project.name !== 'phone', 'about a phone only')
  await page.addInitScript(() => {
    const place = {
      id: 3094802,
      names: { pl: 'Kraków', en: 'Krakow' },
      admin1: 'Małopolskie',
      country: 'Polska',
      latitude: 50.06143,
      longitude: 19.93658
    }
    localStorage.setItem('weatherhub:places:v1', JSON.stringify([place]))
  })
  await page.goto('/pl/')
  // The place's card and the weather now in it.
  await expect(page.locator('main').getByText('Kraków').first()).toBeVisible()
  await page.waitForLoadState('networkidle')
  await expectReflow(page)
  await page.getByRole('button', { name: /^Jednostki/ }).click()
  const menu = page.getByRole('dialog')
  await expect(menu).toBeVisible()
  const { x, width } = (await menu.boundingBox())!
  expect(x).toBeGreaterThanOrEqual(0)
  expect(x + width).toBeLessThanOrEqual(390)
  expect(await menu.evaluate((el) => el.scrollWidth - el.clientWidth)).toBe(0)
})

test('a long name and a password have room on a phone with text at 200%', async ({ page }) => {
  test.skip(test.info().project.name !== 'phone', 'about a phone only')
  const width = async (what: Locator) => (await what.boundingBox())!.width
  await page.goto('/pl/account/sign-up')
  await expectReflow(page)
  expect(await width(page.getByLabel('Hasło', { exact: true }))).toBeGreaterThan(150)

  const person = somebody('Aleksandra Konstantynopolitańczykowska')
  await signIn(page, person)
  await expectReflow(page)
  expect(await width(page.getByRole('heading', { name: person.name }))).toBeGreaterThan(150)
})

test('the check itself fails on a violation', async ({ page }) => {
  await page.goto('/pl/sources')
  // After hydration, which would otherwise patch the extra image away.
  await page.waitForLoadState('networkidle')
  await page.evaluate(() => {
    const image = document.createElement('img')
    image.src = '/favicon.ico'
    document.querySelector('main')?.append(image)
  })
  await expect(expectNoAxeViolations(page)).rejects.toThrow(/image-alt/)
})
