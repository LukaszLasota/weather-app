import { expect, test } from './test'

/** The height of the header (px) that the menu may take at each width: rows of links, and one line from 768 px. */
const HEIGHTS: [width: number, height: number][] = [
  [320, 225],
  [360, 225],
  [375, 177],
  [390, 177],
  [412, 177],
  [768, 65],
  [820, 65],
  [1024, 65],
  [1280, 65]
]

for (const lang of ['pl', 'en'])
  for (const viewed of [false, true])
    test(`the menu fits (${lang}, ${viewed ? 'with' : 'without'} a place viewed last)`, async ({
      page,
      isMobile
    }) => {
      test.skip(isMobile, 'the same at every width')
      if (viewed)
        await page.addInitScript(() =>
          localStorage.setItem(
            'weatherhub:last-place:v2',
            JSON.stringify({
              id: 3094802,
              names: { pl: 'Kraków', en: 'Kraków' },
              latitude: 50.06143,
              longitude: 19.93658,
              slug: '3094802-krakow'
            })
          )
        )
      await page.goto(`/${lang}/`)
      const menu = page.getByRole('navigation').first().getByRole('link')
      await expect(menu).toHaveCount(viewed ? 6 : 5)
      for (const [width, height] of HEIGHTS) {
        await page.setViewportSize({ width, height: 800 })
        const header = (await page.locator('header').first().boundingBox())!
        expect.soft(header.height, `${width} px`).toBeLessThanOrEqual(height)
      }
    })

test('below desktop width the logo leads to the start page, and the dashboard is in the menu', async ({
  page,
  isMobile
}) => {
  await page.goto('/pl/map/')
  const menu = page.getByRole('navigation').first()
  await expect(menu.getByRole('link', { name: 'Start' })).toBeVisible({ visible: !isMobile })
  await menu.getByRole('link', { name: 'Pulpit' }).click()
  await expect(page).toHaveURL(/\/pl\/dashboard\/?$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Pulpit' })).toBeVisible()
  await expect(menu.getByRole('link', { name: 'Pulpit' })).toHaveAttribute('aria-current', 'page')
  await page.getByRole('link', { name: 'WeatherHub, strona startowa' }).click()
  await expect(page).toHaveURL(/\/pl\/?$/)
})
