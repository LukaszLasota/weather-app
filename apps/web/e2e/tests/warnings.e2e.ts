import { expect, test } from '@playwright/test'

test('a place in Poland shows its warnings, and its card on the start page marks them', async ({
  page
}) => {
  await page.goto('/pl/place/3094802-krakow')
  const section = page.getByRole('region', { name: 'Ostrzeżenia meteorologiczne' })
  const description = section.getByText('Prognozuje się wystąpienie silnego wiatru')
  await expect(section.getByText('Ostrzeżenie 2. stopnia: Silny wiatr')).toBeVisible()
  await expect(description).toBeHidden()
  await section.getByText('Ostrzeżenie 2. stopnia').click()
  await expect(description).toBeVisible()
  await expect(section.getByText('miasto Kraków')).toBeVisible()

  await page.getByRole('button', { name: 'Dodaj do moich miejsc' }).click()
  await page.getByRole('link', { name: 'Start', exact: true }).click()
  const places = page.getByRole('region', { name: 'Twoje miejsca' })
  await expect(
    places.getByRole('link', { name: /Kraków.*Ostrzeżenie 2\. stopnia: Silny wiatr/ })
  ).toBeVisible()
})

test('a place without a warning says so', async ({ page }) => {
  await page.goto('/en/place/3099434-gdansk')
  await expect(page.getByText('No weather warnings from IMGW (city of Gdańsk).')).toBeVisible()
})
