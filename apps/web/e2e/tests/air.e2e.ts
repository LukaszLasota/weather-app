import { expect, test } from '@playwright/test'

test('a place in Poland shows the model and the nearest station', async ({ page, request }) => {
  // The API collects the stations some seconds after its start.
  test.setTimeout(60_000)
  await expect
    .poll(async () => (await request.get('/api/air/stations')).status(), {
      timeout: 25_000,
      intervals: [2000]
    })
    .toBe(200)
  await page.goto('/pl/place/3094802-krakow')
  const card = page.getByRole('region', { name: 'Jakość powietrza' })
  await expect(card.getByText('Zadowalająca', { exact: true })).toBeVisible()
  await expect(card.getByText('indeks europejski: 35')).toBeVisible()
  await expect(card.getByText(/^7,8\sµg\/m³$/)).toBeVisible()
  await expect(card.getByText(/Prognoza modelu na godzinę \d\d:00\./)).toBeVisible()
  await expect(card.getByText('Dobry', { exact: true })).toBeVisible()
  await expect(card.getByText(/Kraków, Aleja Krasińskiego, \d,\d\skm stąd/)).toBeVisible()
})

test('a place abroad shows the model alone', async ({ page }) => {
  await page.goto('/en/place/@52.52,13.41')
  const card = page.getByRole('region', { name: 'Air quality' })
  await expect(card.getByText('Fair', { exact: true })).toBeVisible()
  await expect(card.getByText('Source: the CAMS model, through Open-Meteo.')).toBeVisible()
  await expect(card.getByRole('heading', { name: 'Measured nearby' })).toHaveCount(0)
})
