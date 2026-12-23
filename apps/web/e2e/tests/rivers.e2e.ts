import { expect, test } from '@playwright/test'

test('a place in Poland shows the nearest river gauge, its change and the river warnings', async ({
  page
}) => {
  await page.goto('/pl/place/3094802-krakow')
  const card = page.getByRole('region', { name: 'Stan wody w pobliżu' })
  await expect(card.getByText('Wisła', { exact: true })).toBeVisible()
  await expect(card.getByText(/wodowskaz Kraków - Bielany, \d,\d\skm stąd/)).toBeVisible()
  await expect(card.getByText(/^196\scm$/)).toBeVisible()
  await expect(card.getByText('poniżej stanu ostrzegawczego')).toBeVisible()
  // The database holds a reading of 184 cm from a day ago (prepare-db.mjs).
  await expect(card.getByText(/O 12\scm wyżej niż dobę temu/)).toBeVisible()

  const drought = card.getByText('Spodziewane jest dalsze utrzymywanie się niskich przepływów')
  await expect(drought).toBeHidden()
  await card.getByText('Susza hydrologiczna').click()
  await expect(drought).toBeVisible()
})

test('a place abroad has no river card', async ({ page }) => {
  // A position in Ostrava, so close that only the county tells it is abroad;
  // the forecast has come once the hours are there.
  await page.goto('/en/place/@49.82,18.26')
  await expect(page.getByRole('heading', { name: 'Next 48 hours' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Water level nearby' })).toHaveCount(0)
})
