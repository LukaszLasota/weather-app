import { type Page, expect, test } from '@playwright/test'

interface Person {
  sub: string
  name: string
  email: string
  picture?: string
}

/** The one-time code of a provider here says who signs in (e2e/support/fake-sources.mjs). */
const personCode = (person: Person) => Buffer.from(JSON.stringify(person)).toString('base64url')

/** Someone new for each test: they all share one database. */
function somebody(name: string, more: Partial<Person> = {}): Person {
  const sub = String(Math.floor(Math.random() * 1e12))
  return { sub, name, email: `${sub}@example.com`, ...more }
}

/** Google's or GitHub's page, with a link for agreeing and one for going back. */
async function standInFor(page: Page, address: string, person: Person) {
  await page.route(`${address}**`, (route) => {
    const asked = new URL(route.request().url()).searchParams
    const back = (answer: Record<string, string>) => {
      const url = new URL(asked.get('redirect_uri')!)
      url.search = new URLSearchParams({ ...answer, state: asked.get('state')! }).toString()
      return url.href.replaceAll('&', '&amp;')
    }
    return route.fulfill({
      contentType: 'text/html',
      body: `<h1>Stand-in</h1>
        <a href="${back({ code: personCode(person) })}">Agree</a>
        <a href="${back({ error: 'access_denied' })}">Cancel</a>`
    })
  })
}
const GOOGLE = 'https://accounts.google.com/'
const GITHUB = 'https://github.com/login/oauth/authorize'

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
    await expect(page.getByRole('link', { name: 'Zaloguj się' })).toBeVisible()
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

  const asked = accountRequests(page)
  for (const path of ['/en/', '/en/account/']) {
    asked.length = 0
    await page.goto(path)
    await expect(page.getByRole('link', { name: 'Your account: Jan Kowalski' })).toBeVisible()
    await page.waitForLoadState('networkidle')
    expect(asked.filter((request) => request !== 'GET /api/account/avatar')).toEqual([
      'GET /api/account'
    ])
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
