import { type Page, expect, test } from '@playwright/test'

/** Where the map, still showing all of Poland, has a point: as `fitBounds` of WeatherMap puts it. */
async function onMap(page: Page, lat: number, lon: number) {
  const { width, height } = (await page.locator('.maplibregl-canvas').boundingBox())!
  const mercator = (north: number) =>
    (Math.log(Math.tan(Math.PI / 4 + (north * Math.PI) / 360)) * 180) / Math.PI
  const [west, south, east, north] = [14.1, mercator(49), 24.2, mercator(54.9)]
  const scale = Math.min((width - 32) / (east - west), (height - 32) / (north - south))
  return {
    x: width / 2 + (lon - (west + east) / 2) * scale,
    y: height / 2 - (mercator(lat) - (south + north) / 2) * scale
  }
}

test.beforeEach(({ page }) =>
  // The background comes from another service: here it is empty.
  page.route('https://tiles.openfreemap.org/**', (route) =>
    route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
  )
)

test('the warnings colour their counties, and a click opens those of one', async ({ page }) => {
  await page.goto('/pl/map')
  // The borders of the counties are big: they load with their layer, not before.
  await expect(page.locator('link[href*="counties.topo"]')).toHaveCount(0)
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

test('the layers are chosen, read and opened from the keyboard', async ({ page }) => {
  await page.goto('/pl/map')
  const layer = (name: string) => page.getByRole('radio', { name })
  await expect(page.getByRole('slider')).toBeVisible()
  await layer('Pogoda').focus()

  await page.keyboard.press('ArrowRight')
  await expect(layer('Ostrzeżenia')).toBeFocused()
  await expect(page).toHaveURL(/\?layer=warnings$/)
  const warnings = page.getByRole('region', { name: 'Ostrzeżenia meteorologiczne' })
  const warning = warnings.locator('summary', { hasText: 'Ostrzeżenie 2. stopnia: Silny wiatr' })
  await warning.focus()
  await page.keyboard.press('Enter')
  await expect(warnings.getByText('małopolskie (1): Kraków')).toBeVisible()

  await layer('Ostrzeżenia').focus()
  for (const [name, address] of [
    ['Powietrze', 'air'],
    ['Rzeki', 'rivers']
  ] as const) {
    await page.keyboard.press('ArrowRight')
    await expect(layer(name)).toBeFocused()
    await expect(page).toHaveURL(new RegExp(`\\?layer=${address}$`))
    // The name of a station opens its panel, and Escape goes back to the name.
    const station = page.getByRole('table').getByRole('button').first()
    await station.focus()
    await page.keyboard.press('Enter')
    await expect(page.locator('main :focus')).toHaveRole('heading')
    await page.keyboard.press('Escape')
    await expect(station).toBeFocused()
    await layer(name).focus()
  }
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

for (const [layer, lat, lon, name] of [
  ['air', 50.0577, 19.9262, 'Kraków, Aleja Krasińskiego'],
  ['rivers', 50.0436, 19.8406, 'Wisła']
] as const)
  test(`a click on a point of the layer "${layer}" opens its station`, async ({ page }) => {
    await page.goto(`/pl/map?layer=${layer}`)
    await expect(page.getByRole('caption')).toContainText('Pokazane')
    const panel = page.getByRole('region', { name, exact: true })
    await expect(async () => {
      const position = await onMap(page, lat, lon)
      await page.locator('.maplibregl-canvas').click({ position })
      await expect(panel).toBeVisible({ timeout: 1000 })
    }).toPass()
    await expect(panel.getByRole('heading')).toBeFocused()
    await page.keyboard.press('Escape')
    await expect(panel).toHaveCount(0)
    await expect(page.locator('.maplibregl-canvas')).toBeFocused()
  })

test('without its background the map still shows a layer, and tries again when told', async ({
  page
}) => {
  let asked = 0
  let down = true
  await page.route('https://tiles.openfreemap.org/**', (route) => {
    asked++
    return down ? route.abort() : route.fulfill({ json: { version: 8, sources: {}, layers: [] } })
  })
  await page.goto('/pl/map?layer=air')
  const alert = page.getByRole('alert')
  await expect(alert).toBeVisible()
  const click = async (lat: number, lon: number, name: string) => {
    const panel = page.getByRole('region', { name, exact: true })
    await expect(async () => {
      await page.locator('.maplibregl-canvas').click({ position: await onMap(page, lat, lon) })
      await expect(panel).toBeVisible({ timeout: 1000 })
    }).toPass()
  }
  await click(50.0577, 19.9262, 'Kraków, Aleja Krasińskiego')
  await page.keyboard.press('Escape')
  await page.getByRole('radio', { name: 'Rzeki' }).click()
  await click(50.0436, 19.8406, 'Wisła')
  await page.keyboard.press('Escape')
  expect(asked).toBe(1)

  down = false
  await alert.getByRole('button').click()
  await expect(alert).toHaveCount(0)
  await expect.poll(() => asked).toBe(2)
  await click(50.0436, 19.8406, 'Wisła')
})

for (const [layer, path, message, silent] of [
  [
    'warnings',
    '**/api/warnings',
    'Nie udało się sprawdzić ostrzeżeń meteorologicznych.',
    /Brak ostrzeżeń|stopień \(0\)/
  ],
  ['rivers', '**/api/rivers', 'Nie udało się pobrać stanów wody', /Pokazane: 0|\(0\)/],
  ['air', '**/api/air/stations', 'Nie udało się pobrać pomiarów powietrza', /Pokazane: 0|\(0\)/]
] as const)
  test(`without its source the layer "${layer}" says so`, async ({ page }) => {
    await page.route(path, (route) =>
      route.fulfill({ status: 503, json: { error: 'source_unavailable', message: 'x' } })
    )
    await page.goto(`/pl/map?layer=${layer}`)
    await expect(page.getByRole('alert').getByText(message)).toBeVisible()
    // Nothing that reads as "there is nothing".
    await expect(page.getByText(silent)).toHaveCount(0)
    // The others work on.
    await page.getByRole('radio', { name: 'Pogoda' }).click()
    await expect(page.getByRole('row', { name: /Warszawa/ })).toBeVisible()
  })
