import { expect, test } from './test'

test('a script that someone gets into a page does not run', async ({ browser }) => {
  // Not the context of the test, which would fail on the refusal.
  const page = await (await browser.newContext()).newPage()
  const refused = page.waitForEvent('console', (message) =>
    message.text().includes('Content Security Policy')
  )
  await page.goto('/pl/')
  await page.evaluate(() => {
    const script = document.createElement('script')
    script.textContent = 'document.title = "hacked"'
    document.body.append(script)
  })
  await refused
  await expect(page).not.toHaveTitle('hacked')
})

test('the documentation of the API works under its own policy', async ({ page }) => {
  await page.goto('/api/docs/')
  await page.getByRole('button', { name: /GET\s*\/api\/health/ }).click()
  await page.getByRole('button', { name: 'Try it out' }).click()
  await page.getByRole('button', { name: 'Execute' }).click()
  await expect(page.locator('.live-responses-table').getByText('"status": "ok"')).toBeVisible()
})
