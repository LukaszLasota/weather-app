import { expect, test } from '@playwright/test'

test.beforeEach(({ page }) =>
  // The background comes from another service: here it is empty.
  page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
  )
)

test('the warnings colour their counties, and a click opens those of one', async ({ page }) => {
  await page.goto('/pl/map')
  await expect(page.getByRole('slider')).toBeVisible()
  await page.getByRole('radio', { name: 'Ostrzeżenia' }).click()
  await expect(page).toHaveURL(/\?layer=warnings$/)
  await expect(page.getByRole('slider')).toHaveCount(0)
  await expect(page.getByRole('list', { name: 'Legenda' })).toContainText(/2\. stopień \([1-9]/)
  const list = page.getByRole('region', { name: 'Ostrzeżenia meteorologiczne' })
  await list.getByText('Ostrzeżenie 2. stopnia: Silny wiatr').click()
  await expect(list.getByText('małopolskie (1): Kraków')).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Ostrzeżenia hydrologiczne' })).toBeVisible()

  // The middle of the map is the middle of Poland, where nothing is announced.
  const panel = page.getByRole('region', { name: /^(powiat|miasto) / })
  await expect(async () => {
    await page.locator('.maplibregl-canvas').click()
    await expect(panel).toBeVisible({ timeout: 1000 })
  }).toPass()
  await expect(panel).toContainText('Brak ostrzeżeń meteorologicznych IMGW')
  await expect(panel.getByRole('heading')).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(panel).toHaveCount(0)
})

test('the gauges are in a table, and one opens its level and its place', async ({ page }) => {
  await page.goto('/en/map?layer=rivers')
  // The first rows of all the gauges, until a voivodeship is chosen.
  await expect(page.getByRole('caption')).toContainText('15 of 321')
  await page.getByLabel('Voivodeship').selectOption({ label: 'Lesser Poland' })
  await expect(page.getByRole('caption')).toContainText('1 of 1')
  await page.getByRole('button', { name: 'Wisła, Kraków - Bielany' }).click()
  const panel = page.getByRole('region', { name: 'Wisła' })
  await expect(panel.getByText('below the warning level')).toBeVisible()
  await expect(panel.getByRole('heading')).toBeFocused()
  await panel.getByRole('link', { name: /Forecast for this place/ }).click()
  await expect(page).toHaveURL(/\/en\/place\//)
})

test('the air stations come from the address', async ({ page, request }) => {
  // The API collects the stations some seconds after its start.
  test.setTimeout(60_000)
  await expect
    .poll(async () => (await request.get('/api/air/stations')).status(), {
      timeout: 25_000,
      intervals: [2000]
    })
    .toBe(200)
  await page.goto('/pl/map?layer=air')
  await expect(page.getByRole('radio', { name: 'Powietrze' })).toBeChecked()
  const row = page.getByRole('row', { name: /Kraków, Aleja Krasińskiego/ })
  await expect(row).toContainText('Dobry')
  await expect(page.getByRole('list', { name: 'Legenda' })).toContainText(
    'bardzo dobry lub dobry (108)'
  )
})

for (const [layer, path, message] of [
  ['warnings', '**/api/warnings', 'Nie udało się sprawdzić ostrzeżeń meteorologicznych.'],
  ['rivers', '**/api/rivers', 'Nie udało się pobrać stanów wody'],
  ['air', '**/api/air/stations', 'Nie udało się pobrać pomiarów powietrza']
] as const)
  test(`without its source the layer "${layer}" says so`, async ({ page }) => {
    await page.route(path, (route) =>
      route.fulfill({ status: 503, json: { error: 'source_unavailable', message: 'x' } })
    )
    await page.goto(`/pl/map?layer=${layer}`)
    await expect(page.getByText(message)).toBeVisible()
    await expect(page.getByText(/^Brak ostrzeżeń/)).toHaveCount(0)
    // The others work on.
    await page.getByRole('radio', { name: 'Pogoda' }).click()
    await expect(page.getByRole('row', { name: /Warszawa/ })).toBeVisible()
  })
