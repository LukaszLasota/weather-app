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
  '/pl/sources',
  '/en/sources',
  '/pl/privacy',
  '/en/privacy',
  '/pl/place/999999999-nowhere'
]

for (const scheme of ['light', 'dark'] as const) {
  test.describe(`${scheme} theme`, () => {
    test.use({ colorScheme: scheme })

    for (const path of PAGES)
      test(`${path} has no WCAG 2.1 AA violations`, async ({ page }) => {
        await page.goto(path)
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
        // Charts and data load after the page: check what the visitor ends up with.
        // (Kraków's climate shows the NASA POWER stand-in or, once its ERA5 cell
        // is ready during the run, the ERA5 normal; both must pass.)
        await page.waitForLoadState('networkidle')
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
