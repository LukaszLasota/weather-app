import { expect, test, type Page } from '@playwright/test'

/** The background comes from another service: here it is empty. */
const noBackground = (page: Page) =>
  page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
  )

test.beforeEach(({ page }) => noBackground(page))

test('a point from the address asks the API once, and opens its forecast', async ({ page }) => {
  const asked: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (/^\/api\/(forecast|places)/.test(pathname)) asked.push(pathname)
  })
  await page.goto('/pl/map?at=50.06,19.94')
  const link = page.getByRole('link', { name: 'Prognoza dla miejsca: Kraków' })
  await expect(link).toBeVisible()
  expect(asked.sort()).toEqual(['/api/forecast', '/api/places/nearest'])
  await link.click()
  await expect(page).toHaveURL(/\/pl\/place\/(@|%40)50\.06(,|%2C)19\.94\/?$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Kraków' })).toBeVisible()
})

test('a click where a marker without room is hidden picks the point under it', async ({ page }) => {
  await page.goto('/pl/map')
  // On the map but hidden by a bigger city's marker.
  const hidden = page.locator('.maplibregl-marker:has(> button.invisible)')
  await expect(hidden.first()).toBeAttached()
  const spot = await hidden.evaluateAll((elements) => {
    const points = elements.map((element) => {
      const { x, y, width, height } = element.getBoundingClientRect()
      return { x: x + width / 2, y: y + height - 4 }
    })
    // One in the view that no visible marker or control covers.
    return points.find(({ x, y }) => {
      const top = document.elementFromPoint(x, y)
      return top?.closest('.maplibregl-canvas-container') && !top.closest('button')
    })
  })
  expect(spot).toBeDefined()
  await page.mouse.click(spot!.x, spot!.y)
  await expect(page.getByRole('img', { name: 'Wybrane miejsce' })).toBeAttached()
  await expect(page).toHaveURL(/\?at=5\d(\.\d+)?,\d+(\.\d+)?$/)
})

test('a city on the map opens from the keyboard, and Escape goes back to it', async ({ page }) => {
  await page.goto('/pl/map')
  const krakow = page.getByRole('button', { name: /Kraków/ })
  await krakow.press('Enter')
  await expect(page.getByRole('heading', { level: 2, name: 'Kraków' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(krakow).toBeFocused()
  await expect(page).toHaveURL(/\/pl\/map\/?$/)
})
