import { type Browser, type Page, expect, test } from '@playwright/test'
import { readFile } from 'node:fs/promises'
import { expectNoAxeViolations } from './axe'
import { GITHUB, expectSaved, savedIds, signIn, somebody, standInFor } from './sign-in'

const KRAKOW = 3094802
const GDANSK = 3099434
const SLUGS = { [KRAKOW]: 'krakow', [GDANSK]: 'gdansk' }

async function toggle(page: Page, id: keyof typeof SLUGS, name: string) {
  await page.goto(`/pl/place/${id}-${SLUGS[id]}`)
  await page.getByRole('button', { name }).click()
}
const add = (page: Page, id: keyof typeof SLUGS) => toggle(page, id, 'Dodaj do moich miejsc')

/** Another device: a browser of its own. */
async function device(browser: Browser) {
  const context = await browser.newContext()
  return context.newPage()
}

test('two devices share the list, and a removed place stays removed', async ({ page, browser }) => {
  const person = somebody('Jan Kowalski')
  await add(page, KRAKOW)
  await signIn(page, person)
  await expect(page.getByText('Miejsca dodane do konta z tej przeglądarki: 1.')).toBeVisible()

  const other = await device(browser)
  await signIn(other, person)
  await other.goto('/pl/')
  const card = other.getByRole('main').getByRole('listitem').filter({ hasText: 'Kraków' })
  await expect(card).toBeVisible()
  await card.getByRole('button', { name: /Usuń/ }).click()
  await add(other, GDANSK)
  await expectSaved(other)
  expect(await savedIds(other)).toEqual([GDANSK])

  // The first device still has the old list open when it comes back.
  expect(await savedIds(page)).toEqual([KRAKOW])
  await page.goto('/pl/')
  await expect.poll(() => savedIds(page)).toEqual([GDANSK])
  await expect(page.getByRole('main').getByRole('listitem').first()).toContainText('Gdańsk')
  await expectSaved(page)
  await other.context().close()
})

test('a place removed in one tab does not come back from another', async ({ page, context }) => {
  await add(page, KRAKOW)
  await signIn(page, somebody('Jan'))
  await page.goto(`/pl/place/${GDANSK}-gdansk`)
  const button = page.getByRole('button', { name: 'Dodaj do moich miejsc' })
  await expect(button).toBeVisible()
  const tab = await context.newPage()
  await toggle(tab, KRAKOW, 'W moich miejscach')
  await tab.close()
  await button.click()
  await expectSaved(page)
  expect(await savedIds(page)).toEqual([GDANSK])
})

test('changes of two devices at the same time are joined', async ({ page, browser }) => {
  const person = somebody('Jan')
  await signIn(page, person)
  const other = await device(browser)
  await signIn(other, person)
  // One saves while the other has no network.
  await page.goto(`/pl/place/${KRAKOW}-krakow`)
  await page.route('**/api/account/data', (route) => route.abort())
  await page.getByRole('button', { name: 'Dodaj do moich miejsc' }).click()
  await add(other, GDANSK)
  await expectSaved(other)
  await page.unroute('**/api/account/data')
  await page.goto('/pl/')
  await expect.poll(() => savedIds(page)).toEqual([GDANSK, KRAKOW])
  await expectSaved(page)
  await other.goto('/pl/')
  await expect.poll(() => savedIds(other)).toEqual([GDANSK, KRAKOW])
  await other.context().close()
})

test('signing out takes the list out of the browser, not out of the account', async ({ page }) => {
  const person = somebody('Jan')
  await add(page, KRAKOW)
  await signIn(page, person)
  await page.getByRole('button', { name: 'Wyloguj', exact: true }).click()
  await expect(page.getByText('Lista miejsc zniknęła z tej przeglądarki')).toBeVisible()
  await expect(page.getByRole('main')).toBeFocused()
  expect(await savedIds(page)).toEqual([])
  expect(await page.evaluate(() => localStorage.getItem('weatherhub:last-place:v2'))).toBe('null')

  await signIn(page, person)
  expect(await savedIds(page)).toEqual([KRAKOW])
})

test('someone else in the same browser gets nothing of the one before', async ({
  page,
  context
}) => {
  const [first, second] = [somebody('Jan'), somebody('Ada')]
  await add(page, KRAKOW)
  await signIn(page, first)
  // The session ends by itself; then someone else signs in.
  await context.clearCookies()
  await signIn(page, second)
  expect(await savedIds(page)).toEqual([])

  // And in two tabs at once: the first one still shows Ada.
  await add(page, GDANSK)
  await expectSaved(page)
  const tab = await context.newPage()
  await signIn(tab, first)
  await expect.poll(() => savedIds(tab)).toEqual([KRAKOW])
  await expect(
    page.getByRole('banner').getByRole('link', { name: 'Twoje konto: Jan' })
  ).toBeVisible()
  await page.goto('/pl/account')
  await expect(page.getByRole('heading', { name: 'Jan' })).toBeVisible()
  expect(await savedIds(page)).toEqual([KRAKOW])
})

test('changes an ended session could not save are lost with a word', async ({ page, context }) => {
  await signIn(page, somebody('Jan'))
  // The session ends after the page has read the list, with nothing to lose yet.
  const read = page.waitForResponse('**/api/account/data')
  await page.goto(`/pl/place/${KRAKOW}-krakow`)
  expect((await read).status()).toBe(200)
  await context.clearCookies()
  await page.getByRole('button', { name: 'Dodaj do moich miejsc' }).click()
  await expect(page.getByRole('alert')).toContainText('Sesja skończyła się, zanim')
  expect(await savedIds(page)).toEqual([])
})

test('connects GitHub, only with the same address, and disconnects it', async ({ page }) => {
  const person = somebody('Jan')
  await signIn(page, person)
  await standInFor(page, GITHUB, somebody('Ada'))
  await page.getByRole('button', { name: 'Połącz GitHub' }).click()
  await page.getByRole('link', { name: 'Agree' }).click()
  await expect(page).toHaveURL('/pl/account/?error=email_mismatch')
  await expect(page.getByRole('alert')).toContainText('inny adres e-mail')

  await page.unroute(`${GITHUB}**`)
  await standInFor(page, GITHUB, { ...person, sub: `${person.sub}7` })
  await page.getByRole('button', { name: 'Połącz GitHub' }).click()
  await page.getByRole('link', { name: 'Agree' }).click()
  await page.getByRole('button', { name: 'Odłącz GitHub' }).click()
  await expect(page.getByText('Odłączono GitHub.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Połącz GitHub' })).toBeFocused()
  await expect(page.getByText('Jedyny sposób logowania')).toBeVisible()
})

test('gives the data as a file, and deletes the account after a yes', async ({ page }) => {
  const person = somebody('Jan')
  await add(page, KRAKOW)
  await signIn(page, person)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Pobierz dane' }).click()
  const file = JSON.parse(await readFile(await (await download).path(), 'utf8')) as {
    account: { email: string }
    places: { id: number }[]
  }
  expect(file.account.email).toBe(person.email)
  expect(file.places.map(({ id }) => id)).toEqual([KRAKOW])

  const opener = page.getByRole('button', { name: 'Usuń konto…' })
  await opener.click()
  const dialog = page.getByRole('alertdialog', { name: 'Usunąć konto?' })
  await expect(dialog.getByRole('button', { name: 'Anuluj' })).toBeFocused()
  await expectNoAxeViolations(page)
  await page.keyboard.press('Escape')
  await expect(dialog).toBeHidden()
  await expect(opener).toBeFocused()

  await opener.click()
  await dialog.getByRole('button', { name: 'Usuń konto' }).click()
  await expect(page.getByText('Konto i jego dane zostały usunięte.')).toBeVisible()
  await expect(page.getByRole('main')).toBeFocused()
  expect(await savedIds(page)).toEqual([])
  // The next sign-in opens a new account, with nothing in it.
  await signIn(page, person)
  expect(await savedIds(page)).toEqual([])
})
