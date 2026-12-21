import { expect, test } from '@playwright/test'

test('the language switch keeps the page, and the start page remembers the choice', async ({
  page
}) => {
  await page.goto('/pl/place/3094802-krakow')
  await expect(page.locator('html')).toHaveAttribute('lang', /^pl/)

  await page.getByRole('link', { name: /^EN/ }).click()
  await expect(page).toHaveURL(/\/en\/place\/3094802-krakow\/?$/)
  // The same page in the other language: focus stays on the switch.
  await expect(page.getByRole('link', { name: /^PL/ })).toBeFocused()
  await expect(page.locator('html')).toHaveAttribute('lang', /^en/)
  await expect(page.getByRole('link', { name: 'Forecast' })).toBeVisible()

  // The bare root follows the saved choice, not the browser's Polish.
  await page.goto('/')
  await expect(page).toHaveURL(/\/en\/$/)
})

test('the bare root picks Polish for a Polish browser and English otherwise', async ({
  browser
}) => {
  for (const [locale, expected] of [
    ['pl-PL', /\/pl\/$/],
    ['de-DE', /\/en\/$/]
  ] as const) {
    const context = await browser.newContext({ locale })
    const page = await context.newPage()
    await page.goto('/')
    await expect(page).toHaveURL(expected)
    await context.close()
  }
})
