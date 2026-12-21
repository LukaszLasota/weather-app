import { expect, test } from '@playwright/test'

test('a new place gets a first normal from NASA POWER, then its climate in a table', async ({
  page
}) => {
  await page.goto('/pl/place/3094802-krakow')
  await page.getByRole('link', { name: 'Klimat: tydzień i ostatnie 30' }).click()

  await expect(page).toHaveURL(/\/pl\/place\/3094802-krakow\/climate\/?$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Kraków na tle normy' })).toBeVisible()
  // The ERA5 cell takes minutes to prepare; until then NASA POWER stands in.
  await expect(page.getByText('Wstępna norma z NASA POWER', { exact: false })).toBeVisible()

  // Every chart can be read as a table.
  const past = page.getByRole('region', { name: /^Ostatnie 30 dni/ })
  await past.getByRole('button', { name: /tabel/i }).click()
  await expect(past.getByRole('table')).toBeVisible()
  await expect(past.getByRole('row')).toHaveCount(31)
})

test('the climate page without a place asks for one', async ({ page }) => {
  await page.goto('/pl/climate')
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  await expect(page.getByLabel('Szukaj miejsca')).toBeVisible()
})
