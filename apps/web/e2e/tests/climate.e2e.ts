import { expect, test } from '@playwright/test'

// A place of its own per project: Kraków's ERA5 cell, which other tests ask
// for, can be ready (about three minutes) before this test runs.
const PLACE = {
  desktop: { path: '3099434-gdansk', name: 'Gdańsk' },
  phone: { path: '3080866-zakopane', name: 'Zakopane' }
}

test('a new place gets a first normal from NASA POWER, then its climate in a table', async ({
  page
}, testInfo) => {
  const place = PLACE[testInfo.project.name as keyof typeof PLACE]
  await page.goto(`/pl/place/${place.path}`)
  await page.getByRole('link', { name: 'Klimat: tydzień i ostatnie 30' }).click()

  await expect(page).toHaveURL(new RegExp(`/pl/place/${place.path}/climate/?$`))
  await expect(
    page.getByRole('heading', { level: 1, name: `${place.name} na tle normy` })
  ).toBeVisible()
  // The ERA5 cell takes minutes to prepare; until then NASA POWER stands in.
  // The API fetches two POWER cells at a time, so with other tests' cells in
  // flight the first answer can be "preparing"; the page asks again after
  // CLIMATE_POLL_MS (15 s).
  // After "preparing" the live region says it too, so only the text on the page counts.
  await expect(
    page.locator('main p:not([role="status"])', { hasText: 'Wstępna norma z NASA POWER' })
  ).toBeVisible({ timeout: 20_000 })

  // Every chart can be read as a table.
  const past = page.getByRole('region', { name: /^Ostatnie 30 dni/ })
  await past.getByRole('button', { name: /tabel/i }).click()
  await expect(past.getByRole('table')).toBeVisible()
  await expect(past.getByRole('row')).toHaveCount(31)
})

test('a city of the map has its climate since 1940, year by year', async ({ page }) => {
  await page.goto('/pl/place/3094802-krakow/climate')
  const lastYear = new Date().getUTCFullYear() - 1
  const years = page.getByRole('region', {
    name: `Średnia temperatura rok po roku, 1940–${lastYear}`
  })
  await expect(years.getByText(/były średnio o .* cieplejsze niż lata 1961–1990/)).toBeVisible()
  // Named from the start; drawn once the visitor gets near it.
  const chart = years.getByRole('img', { name: /^Wykres liniowy/ })
  await expect(chart).toBeVisible()
  await chart.scrollIntoViewIfNeeded()
  await expect(chart.locator('canvas')).toBeVisible()
  await years.getByRole('button', { name: /tabel/i }).click()
  await expect(years.getByRole('row')).toHaveCount(lastYear - 1940 + 2)
  const records = page.getByRole('region', { name: /^Rekordy z lat 1940/ })
  await expect(records.getByText('29 lipca 1994')).toBeVisible()
  await expect(records.getByText('13 stycznia 1987')).toBeVisible()

  // Warsaw's archive is still being downloaded.
  await page.goto('/pl/place/756135-warszawa/climate')
  await expect(page.getByText(/mamy już 25 z \d+ lat/)).toBeVisible()
})

test('two cities are compared: chosen on the page, kept in the address', async ({ page }) => {
  await page.goto('/pl/climate')
  await page.getByRole('link', { name: 'Porównaj klimat dwóch miast' }).click()
  await expect(page).toHaveTitle('Warszawa i Kraków: klimat · WeatherHub')
  // Warsaw's archive is still being downloaded.
  await expect(page.getByText(/^Warszawa: pobieramy .* mamy już 25 z \d+ lat/)).toBeVisible()
  const first = page.getByLabel('Pierwsze miasto')
  await expect(first.getByRole('option', { name: 'Warszawa (pobieramy dane)' })).toBeAttached()
  await first.focus()
  await first.selectOption({ label: 'Gdańsk' })
  await expect(page).toHaveURL(/\/pl\/climate\/compare\?a=3099434&b=3094802$/)
  await expect(first).toBeFocused()
  await expect(
    page.getByText(/^Cieplejsze z dwóch miast w latach .*: Gdańsk, średnio o 0,9\s°C\./)
  ).toBeVisible()
  const chart = page.getByRole('img', { name: /^Wykres liniowy: .* Gdańsk i Kraków/ })
  await expect(chart).toBeVisible()
  await chart.scrollIntoViewIfNeeded()
  await expect(chart.locator('canvas')).toBeVisible()
  const numbers = page.getByRole('table', { name: 'Liczby obok siebie' })
  await expect(
    numbers.getByRole('rowgroup').filter({ hasText: 'Najwyższa temperatura' })
  ).toContainText('1994')

  // The address alone is enough, and only its cities are asked for.
  const asked = new Set<string>()
  page.on('request', (request) => {
    const id = /\/api\/climate\/archive\/(\d+)$/.exec(request.url())?.[1]
    if (id) asked.add(id)
  })
  await page.reload()
  await expect(numbers).toBeVisible()
  await expect(page).toHaveTitle('Gdańsk i Kraków: klimat · WeatherHub')
  expect([...asked].sort()).toEqual(['3094802', '3099434'])
  await expect(page.locator('header a[hreflang]')).toHaveAttribute(
    'href',
    '/en/climate/compare?a=3099434&b=3094802'
  )

  // On the narrowest phone the numbers stay inside their card.
  await page.setViewportSize({ width: 320, height: 800 })
  expect(
    await numbers.evaluate((table) => {
      const card = table.closest('section')!.getBoundingClientRect()
      return table.getBoundingClientRect().right <= card.right
    })
  ).toBe(true)

  // A preview of a link reads the page as it was built, which knows no cities.
  const built = await (await page.request.get(page.url())).text()
  expect(built).toContain('<title>Porównanie klimatu dwóch miast · WeatherHub</title>')

  // Another city is not another page: back is where the visitor came from.
  await page.goBack()
  await expect(page).toHaveURL(/\/pl\/climate$/)
})

test('the climate page without a place asks for one', async ({ page }) => {
  await page.goto('/pl/climate')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByLabel('Szukaj miejsca')).toBeVisible()
})
