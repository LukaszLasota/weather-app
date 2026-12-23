import { expect, test } from '@playwright/test'
import { expectNoAxeViolations } from './axe'

const PAGES = [
  '/pl/',
  '/en/',
  '/pl/place/3094802-krakow',
  '/en/place/3094802-krakow',
  '/pl/place/3094802-krakow/climate',
  '/en/place/3094802-krakow/climate',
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
  '/pl/sources',
  '/en/sources',
  '/pl/privacy',
  '/en/privacy',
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
      })
  })
}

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
