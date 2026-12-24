import { type Page, expect } from '@playwright/test'

export interface Person {
  sub: string
  name: string
  email: string
  picture?: string
}

/** The one-time code of a provider here says who signs in (e2e/support/fake-sources.mjs). */
const personCode = (person: Person) => Buffer.from(JSON.stringify(person)).toString('base64url')

/** Someone new for each test: they all share one database. */
export function somebody(name: string, more: Partial<Person> = {}): Person {
  const sub = String(Math.floor(Math.random() * 1e12))
  return { sub, name, email: `${sub}@example.com`, ...more }
}

/** Google's or GitHub's page, with a link for agreeing and one for going back. */
export async function standInFor(page: Page, address: string, person: Person) {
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
export const GOOGLE = 'https://accounts.google.com/'
export const GITHUB = 'https://github.com/login/oauth/authorize'

/** Signs in with Google, and waits until the list here is the account's. */
export async function signIn(page: Page, person: Person) {
  await standInFor(page, GOOGLE, person)
  await page.goto('/pl/account/sign-in')
  await page.getByRole('button', { name: 'Kontynuuj z Google' }).click()
  await page.getByRole('link', { name: 'Agree' }).click()
  await expect(page.getByRole('heading', { name: person.name })).toBeVisible()
  await expectSaved(page)
}

/** The link in the newest mail to an address, once there are so many. */
export async function linkMailedTo(address: string, count = 1): Promise<string> {
  let mails: { link: string }[] = []
  await expect
    .poll(async () => {
      const answer = await fetch(`http://127.0.0.1:3103/?to=${encodeURIComponent(address)}`)
      mails = (await answer.json()) as { link: string }[]
      return mails.length
    })
    .toBe(count)
  return mails.at(-1)!.link
}

const stored = (page: Page, key: string) =>
  page.evaluate((name) => JSON.parse(localStorage.getItem(name) ?? 'null') as unknown, key)

/** The ids of "my places" in this browser. */
export const savedIds = async (page: Page) =>
  ((await stored(page, 'weatherhub:places:v1')) as { id: number }[] | null)?.map(({ id }) => id) ??
  []

/** Nothing here waits to be sent to the account. */
export const expectSaved = (page: Page) =>
  expect
    .poll(async () => {
      const marker = (await stored(page, 'weatherhub:account:v1')) as {
        copy: { shared: { version: number; places: { id: number }[] }; sent: unknown }
      } | null
      return (
        marker !== null &&
        marker.copy.sent === null &&
        marker.copy.shared.version > 0 &&
        JSON.stringify(marker.copy.shared.places.map(({ id }) => id)) ===
          JSON.stringify(await savedIds(page))
      )
    })
    .toBe(true)
