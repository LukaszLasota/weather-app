import { noBackground } from './no-background'
import { expect, test } from './test'

test.beforeEach(({ page }) => noBackground(page))

test('the best hours of tomorrow, and an activity hour by hour', async ({ page }, testInfo) => {
  await page.goto('/pl/place/3094802-krakow')
  await expect(page.getByRole('heading', { level: 1, name: /Kraków/ })).toBeVisible()
  const menu = page
    .getByRole('navigation', { name: 'Główna nawigacja' })
    .getByRole('link', { name: 'Planer' })
  if (testInfo.project.name === 'desktop') await menu.click()
  else {
    // A phone has no room for it in the menu.
    await expect(menu).toBeHidden()
    await page
      .getByRole('region', { name: /^Kiedy (dziś|jutro) najlepiej\?$/ })
      .getByRole('link', { name: 'Otwórz planer' })
      .click()
  }
  await expect(page).toHaveURL(/\/pl\/place\/3094802-krakow\/planner\/?$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Planer: Kraków' })).toBeVisible()

  // Tomorrow has its hours whatever the time is now: all but the last ones just after midnight.
  await page.getByRole('radio', { name: /^Jutro/ }).check()
  const run = page.getByRole('table', { name: 'Bieganie, jutro' })
  await expect(run.getByRole('rowheader').first()).toHaveText('6:00')
  await expect.poll(() => run.getByRole('row').count()).toBeGreaterThan(15)

  // The other one takes its place.
  await page.getByRole('button', { name: /^Pranie na dworze/ }).press('Enter')
  const laundry = page.getByRole('table', { name: 'Pranie na dworze, jutro' })
  await expect(laundry.getByRole('columnheader', { name: /Wilgotność/ })).toBeVisible()
  await expect(run).toHaveCount(0)

  await page.getByText('Jak oceniamy godziny').click()
  await expect(page.getByRole('table', { name: /^Progi ocen/ })).toBeVisible()
  await page.getByRole('link', { name: 'ostrzeżenia IMGW' }).click()
  await expect(page).toHaveURL(/\/pl\/map\/?\?layer=warnings/)
})

test('the planner of a place found by its name', async ({ page }) => {
  await page.goto('/pl/planner')
  await page.getByRole('combobox').fill('Krak')
  await page
    .getByRole('option', { name: /Kraków/ })
    .first()
    .click()
  await expect(page).toHaveURL(/\/pl\/place\/3094802-krakow\/planner\/?$/)
  await expect(page.getByRole('heading', { level: 1, name: 'Planer: Kraków' })).toBeVisible()
})
