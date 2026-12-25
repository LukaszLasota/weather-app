import { type Page, expect, test } from './test'
import { GOOGLE, expectSaved, linkMailedTo, savedIds, somebody, standInFor } from './sign-in'

const PASSWORD = 'kawa z mlekiem'
const OTHER = 'herbata z cytryną'

async function signUp(page: Page, email: string, { name = 'Jan Kowalski', here = false } = {}) {
  if (!here) {
    await page.goto('/pl/account/sign-in')
    await page.getByRole('link', { name: 'Załóż konto' }).click()
  }
  await page.getByLabel('Imię lub nazwa').fill(name)
  await page.getByLabel('Adres e-mail', { exact: true }).fill(email)
  await page.getByLabel('Hasło', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Załóż konto' }).click()
  await expect(page.getByRole('alert')).toHaveText(new RegExp(`Sprawdź pocztę.*${email}`))
}

async function confirm(page: Page, email: string) {
  await page.goto(await linkMailedTo(email))
  await expect(page.getByText(`Adres: ${email}`)).toBeVisible()
  await page.getByLabel('Hasło', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Potwierdź i zaloguj się' }).click()
  await expect(page).toHaveURL('/pl/account/')
}

async function signIn(page: Page, email: string, password: string) {
  await page.goto('/pl/account/sign-in')
  await page.getByLabel('Adres e-mail', { exact: true }).fill(email)
  await page.getByLabel('Hasło', { exact: true }).fill(password)
  await page.getByLabel('Hasło', { exact: true }).press('Enter')
}

test('signs up, confirms the address and takes the list along', async ({ page }) => {
  const { email } = somebody('')
  await page.goto('/pl/place/3094802-krakow')
  await page.getByRole('button', { name: 'Dodaj do moich miejsc' }).click()
  await signUp(page, email)
  // Not signed in before the address is confirmed.
  expect(await page.context().cookies()).not.toContainEqual(
    expect.objectContaining({ name: '__Host-weatherhub.session_token' })
  )
  await confirm(page, email)
  await expect(page.getByRole('heading', { name: 'Jan Kowalski' })).toBeVisible()
  await expectSaved(page)
  expect(await savedIds(page)).toEqual([3094802])

  // The link has been used. Its token stays neither in the address nor under "back".
  await page.goto(await linkMailedTo(email))
  await expect(page).toHaveURL('/pl/account/confirm/')
  await page.goBack()
  await expect(page).toHaveURL('/pl/account/')
  await page.goForward()
  await expect(page).toHaveURL('/pl/account/confirm/')
  await expect(page.getByRole('alert')).toHaveText(/tylko po otwarciu linku z maila/)
  await page.goto(await linkMailedTo(email))
  await page.getByLabel('Hasło', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Potwierdź i zaloguj się' }).click()
  await expect(page.getByRole('alert')).toHaveText(/Ten link już nie działa/)
})

test('a password that is easy to guess is refused, with the reason', async ({ page }) => {
  await page.goto('/pl/account/sign-up')
  await page.getByLabel('Imię lub nazwa').fill('Jan Kowalski')
  await page.getByLabel('Adres e-mail', { exact: true }).fill(somebody('').email)
  const password = page.getByLabel('Hasło', { exact: true })
  for (const easy of ['1234567890', 'kowalski2026']) {
    await password.fill(easy)
    await page.getByRole('button', { name: 'Załóż konto' }).click()
    await expect(page.getByRole('alert')).toHaveText(/To hasło łatwo odgadnąć/)
  }
  await password.fill('mleko z miodem')
  await page.getByRole('button', { name: 'Załóż konto' }).click()
  await expect(page.getByRole('alert')).toHaveText(/wyciekły z innych stron/)
  // Nothing else has to be typed again.
  await password.fill(PASSWORD)
  await page.getByRole('button', { name: 'Załóż konto' }).click()
  await expect(page.getByRole('alert')).toHaveText(/Sprawdź pocztę/)
})

test('a form with the hidden field filled in opens no account', async ({ page }) => {
  const { email } = somebody('')
  await page.goto('/pl/account/sign-up')
  // A name, an address and a password: nobody comes across a fourth field.
  await expect(page.getByRole('textbox')).toHaveCount(3)
  // As a program would, once the page is alive: what is there before is dropped.
  await expect(page.getByRole('button', { name: 'Załóż konto' })).toBeEnabled()
  await page.locator('input[name="remarks"]').fill('https://spam.example')
  await signUp(page, email, { here: true })

  // Were it a person after all, their browser having filled it in, the next try works.
  await page.getByRole('button', { name: 'Popraw adres albo wyślij ponownie' }).click()
  await page.getByLabel('Hasło', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Załóż konto' }).click()
  await expect(page.getByRole('alert')).toHaveText(/Sprawdź pocztę/)
  // The one mail is of this try.
  await linkMailedTo(email, 1)
  await confirm(page, email)
})

test('a new password by mail signs out the other devices', async ({ page, browser }) => {
  const { email } = somebody('')
  await signUp(page, email)
  await confirm(page, email)

  const context = await browser.newContext()
  const other = await context.newPage()
  await signIn(other, email, OTHER)
  await expect(other.getByRole('alert')).toHaveText(/hasło się nie zgadza/)
  await other.getByRole('link', { name: 'Nie pamiętasz hasła?' }).click()
  // The page before has a field with the same label.
  await expect(other.getByRole('heading', { name: 'Nowe hasło' })).toBeVisible()
  await other.getByLabel('Adres e-mail', { exact: true }).fill(email)
  await other.getByRole('button', { name: 'Wyślij link' }).click()
  await expect(other.getByRole('alert')).toHaveText(/Sprawdź pocztę/)

  await other.goto(await linkMailedTo(email, 2))
  await expect(other).toHaveURL('/pl/account/new-password/')
  await other.getByLabel('Ustaw nowe hasło', { exact: true }).fill('krótkie')
  await other.getByRole('button', { name: 'Zapisz hasło' }).click()
  await expect(other.getByLabel('Ustaw nowe hasło', { exact: true })).toBeFocused()
  await other.getByLabel('Ustaw nowe hasło', { exact: true }).fill(OTHER)
  await other.getByRole('button', { name: 'Zapisz hasło' }).click()
  await expect(other.getByRole('alert')).toHaveText(/Hasło zostało zmienione/)

  await page.reload()
  await expect(page.getByText('nikt nie jest zalogowany')).toBeVisible()
  await signIn(page, email, PASSWORD)
  await expect(page.getByRole('alert')).toHaveText(/hasło się nie zgadza/)
  await signIn(page, email, OTHER)
  await expect(page.getByRole('heading', { name: 'Jan Kowalski' })).toBeVisible()
  await context.close()
})

test('someone who came with Google adds a password', async ({ page }) => {
  const person = somebody('Ada')
  await standInFor(page, GOOGLE, person)
  await page.goto('/pl/account/sign-in')
  await page.getByRole('button', { name: 'Kontynuuj z Google' }).click()
  await page.getByRole('link', { name: 'Agree' }).click()
  await page.getByRole('button', { name: 'Ustaw hasło' }).click()
  await expect(page.getByText(`idzie na ${person.email}`)).toBeVisible()

  await page.goto(await linkMailedTo(person.email))
  await page.getByLabel('Ustaw nowe hasło', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Zapisz hasło' }).click()
  await expect(page.getByRole('alert')).toHaveText(/Hasło zostało zmienione/)
  await page.getByRole('link', { name: 'Przejdź do logowania' }).click()
  await page.getByLabel('Adres e-mail', { exact: true }).fill(person.email)
  await page.getByLabel('Hasło', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Zaloguj się' }).click()
  await expect(page.getByRole('button', { name: 'Zmień hasło' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Odłącz Google' })).toBeVisible()
})

test('a form filled in before the page came alive is neither lost nor sent by the browser', async ({
  page
}) => {
  // The scripts wait until the form has been filled in.
  let release = () => {}
  const filled = new Promise<void>((resolve) => (release = resolve))
  await page.route('**/_nuxt/*.js', async (route) => {
    await filled
    await route.continue()
  })
  await page.goto('/pl/account/sign-up', { waitUntil: 'commit' })
  await page.getByLabel('Imię lub nazwa').fill('Jan')
  const password = page.getByLabel('Hasło', { exact: true })
  await password.fill(PASSWORD)
  await password.press('Enter')
  release()
  await expect(page.getByRole('button', { name: 'Załóż konto' })).toBeEnabled()
  await expect(page).toHaveURL(/\/pl\/account\/sign-up\/?$/)
  await expect(page.getByLabel('Imię lub nazwa')).toHaveValue('Jan')
  await expect(password).toHaveValue(PASSWORD)
})
