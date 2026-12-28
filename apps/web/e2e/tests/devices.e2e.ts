import { expect, test } from './test'
import { expectNoAxeViolations } from './axe'
import { savedIds, signIn, somebody } from './sign-in'

const WINDOWS =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36 Edg/143.0.0.0'

test('one device signs out another, by keyboard', async ({ page, browser }) => {
  const person = somebody('Jan Kowalski')
  await page.goto('/pl/place/3094802-krakow')
  await page.getByRole('button', { name: 'Dodaj do moich miejsc' }).click()
  await signIn(page, person)

  const context = await browser.newContext({ userAgent: WINDOWS })
  const other = await context.newPage()
  await signIn(other, person)
  expect(await savedIds(other)).toHaveLength(1)

  await page.reload()
  await expect(
    page
      .getByRole('banner')
      .getByRole('link', { name: 'Twoje konto: Jan Kowalski JK', exact: true })
  ).toBeVisible()
  const card = page.getByRole('region', { name: 'Zalogowane urządzenia' })
  const rows = card.getByRole('listitem')
  await expect(rows).toHaveCount(2)
  await expect(rows.first()).toContainText('to urządzenie')
  await expect(rows.first().getByRole('button')).toHaveCount(0)
  await expect(rows.last()).toContainText('Edge, Windows')
  await expectNoAxeViolations(page)

  const button = card.getByRole('button', { name: /^Wyloguj: Edge, Windows/ })
  await button.focus()
  await page.keyboard.press('Enter')
  await expect(card.getByRole('status')).toContainText('Wylogowano: Edge, Windows.')
  await expect(rows).toHaveCount(1)
  await expect(card.getByRole('list', { name: 'Zalogowane urządzenia' })).toBeFocused()

  // The other browser finds out by itself, and keeps nothing of the account.
  await other.reload()
  await expect(other.getByText('nikt nie jest zalogowany')).toBeVisible()
  expect(await savedIds(other)).toEqual([])
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Jan Kowalski' })).toBeVisible()
  await context.close()
})
