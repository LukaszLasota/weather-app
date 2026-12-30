import { type Page, expect, test } from './test'
import { GITHUB, GOOGLE, somebody, standInFor } from './sign-in'

/** The requests to our API about accounts that the page has made. */
function accountRequests(page: Page): string[] {
  const seen: string[] = []
  page.on('request', (request) => {
    const { pathname } = new URL(request.url())
    if (/^\/api\/(account|auth)/.test(pathname)) seen.push(`${request.method()} ${pathname}`)
  })
  return seen
}

test('a guest asks nothing about accounts', async ({ page }) => {
  const asked = accountRequests(page)
  for (const path of ['/pl/', '/pl/place/3094802-krakow', '/pl/climate', '/pl/privacy']) {
    await page.goto(path)
    // The page of a place has a link of the same name in its text.
    await expect(page.getByRole('banner').getByRole('link', { name: 'Zaloguj się' })).toBeVisible()
    await page.waitForLoadState('networkidle')
  }
  expect(asked).toEqual([])
})

test('signs in with Google, and stays signed in', async ({ page }) => {
  const person = somebody('Jan Kowalski', {
    picture: 'https://lh3.googleusercontent.com/a/x=s96-c'
  })
  await standInFor(page, GOOGLE, person)
  await page.goto('/pl/')
  const button = page.getByRole('banner').getByRole('link', { name: 'Zaloguj się' })
  const before = await button.boundingBox()
  await button.click()
  await page.getByRole('button', { name: 'Kontynuuj z Google' }).click()
  await page.getByRole('link', { name: 'Agree' }).click()

  await expect(page).toHaveURL('/pl/account/')
  await expect(page.getByRole('heading', { name: 'Jan Kowalski' })).toBeVisible()
  await expect(page.getByText(person.email)).toBeVisible()
  const account = page.getByRole('banner').getByRole('link', { name: 'Twoje konto: Jan Kowalski' })
  expect(await account.boundingBox()).toEqual(before)
  // Our own copy of the photo: it has loaded.
  await expect
    .poll(() => account.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth))
    .toBeGreaterThan(0)

  // Each thing once, and nothing to save.
  const everywhere = ['GET /api/account', 'GET /api/account/data']
  const asked = accountRequests(page)
  for (const [path, requests] of [
    ['/en/', everywhere],
    [
      '/en/account/',
      [
        ...everywhere,
        'GET /api/account/options',
        'GET /api/account/push',
        'GET /api/account/sessions',
        'GET /api/account/sign-in-methods'
      ]
    ]
  ] as const) {
    asked.length = 0
    await page.goto(path)
    await expect(page.getByRole('link', { name: 'Your account: Jan Kowalski' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(asked.filter((request) => request !== 'GET /api/account/avatar').sort()).toEqual(
      requests
    )
  }
})

test('signs in with GitHub in English', async ({ page }) => {
  await standInFor(page, GITHUB, somebody('Ada'))
  await page.goto('/en/account/sign-in')
  await page.getByRole('button', { name: 'Continue with GitHub' }).click()
  await page.getByRole('link', { name: 'Agree' }).click()
  await expect(page).toHaveURL('/en/account/')
  await expect(page.getByRole('heading', { name: 'Ada' })).toBeVisible()
  await expect(page.getByRole('banner').getByText('A', { exact: true })).toBeVisible()
})

test('says why there was no sign-in, and lets the person try again', async ({ page }) => {
  await standInFor(page, GOOGLE, somebody('Jan'))
  await page.goto('/pl/account/sign-in')
  await page.getByRole('button', { name: 'Kontynuuj z Google' }).click()
  await page.getByRole('link', { name: 'Cancel' }).click()
  await expect(page).toHaveURL('/pl/account/sign-in/?error=cancelled')
  await expect(page.getByRole('alert')).toHaveText(/Logowanie zostało przerwane/)

  await page.getByRole('button', { name: 'Kontynuuj z Google' }).click()
  await expect(page.getByRole('link', { name: 'Agree' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('button', { name: 'Kontynuuj z Google' })).toBeEnabled()
  await page.getByRole('button', { name: 'Kontynuuj z Google' }).click()
  await page.getByRole('link', { name: 'Agree' }).click()
  await expect(page.getByRole('heading', { name: 'Jan' })).toBeVisible()
})

test('a session that has ended makes the browser a guest again', async ({ page, context }) => {
  await standInFor(page, GOOGLE, somebody('Jan'))
  await page.goto('/pl/account/sign-in')
  await page.getByRole('button', { name: 'Kontynuuj z Google' }).click()
  await page.getByRole('link', { name: 'Agree' }).click()
  await expect(page.getByRole('heading', { name: 'Jan' })).toBeVisible()

  // An outage says nothing about the session.
  await page.route('**/api/account', (route) => route.fulfill({ status: 503, body: '' }))
  await page.reload()
  await expect(page.getByRole('alert')).toHaveText(/Nie udało się wczytać konta/)
  await expect(page.getByRole('banner').getByRole('link', { name: 'Twoje konto' })).toBeVisible()
  await page.unroute('**/api/account')

  await context.clearCookies()
  await page.reload()
  await expect(page.getByText('nikt nie jest zalogowany')).toBeVisible()
  await expect(page.getByRole('banner').getByRole('link', { name: 'Zaloguj się' })).toBeVisible()
})
