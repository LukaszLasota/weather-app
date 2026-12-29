import type { Page } from '@playwright/test'
import { expectNoAxeViolations } from './axe'
import { KRAKOW, keepPlaces } from './dashboard-page'
import { visit } from './service-worker'
import { signIn, somebody } from './sign-in'
import { expect, test } from './test'

// The whole Chromium, still without a window: the headless shell the other tests
// run in refuses notifications, whatever it is allowed.
test.use({ channel: 'chromium', serviceWorkers: 'allow', permissions: ['notifications'] })

/**
 * The browser of the tests has no push service, so its part is played here:
 * an address at Chrome's (e2e/support/fake-sources.mjs) and real keys, kept
 * from page to page.
 */
const subscribing = (page: Page, address: string) =>
  page.addInitScript((endpoint) => {
    const KEPT = 'e2e:subscription'
    interface Kept {
      key: string
      p256dh: string
      auth: string
    }
    const kept = JSON.parse(localStorage.getItem(KEPT) ?? 'null') as Kept | null
    let current = kept && subscription(kept)
    const base64url = (bytes: ArrayBuffer | Uint8Array) =>
      btoa(String.fromCharCode(...new Uint8Array(bytes as ArrayBuffer)))
        .replaceAll('+', '-')
        .replaceAll('/', '_')
        .replace(/=+$/, '')
    PushManager.prototype.getSubscription = () => Promise.resolve(current)
    PushManager.prototype.subscribe = async (options) => {
      const curve = { name: 'ECDH', namedCurve: 'P-256' }
      const { publicKey } = await crypto.subtle.generateKey(curve, true, ['deriveBits'])
      const p256dh = base64url(await crypto.subtle.exportKey('raw', publicKey))
      const auth = base64url(crypto.getRandomValues(new Uint8Array(16)))
      const made = { key: String(options!.applicationServerKey), p256dh, auth }
      localStorage.setItem(KEPT, JSON.stringify(made))
      return (current = subscription(made))
    }
    function subscription({ key, p256dh, auth }: Kept) {
      const text = key.replaceAll('-', '+').replaceAll('_', '/')
      const applicationServerKey = Uint8Array.from(atob(text), (c) => c.charCodeAt(0)).buffer
      return {
        endpoint,
        options: { applicationServerKey, userVisibleOnly: true },
        toJSON: () => ({ endpoint, expirationTime: null, keys: { p256dh, auth } }),
        unsubscribe: () => {
          localStorage.removeItem(KEPT)
          current = null
          return Promise.resolve(true)
        }
      } as unknown as PushSubscription
    }
  }, address)
/** What the last two tests use of a service worker: the types here are those of a page. */
interface WorkerScope {
  clients: object
  registration: ServiceWorkerRegistration
  /** Set by the test: how many it has shown. */
  shown: number
  NotificationEvent: new (type: string, init: { notification: Notification }) => Event
  dispatchEvent: (event: Event) => boolean
}

const address = (end = '') =>
  `https://fcm.googleapis.com/fcm/send/${Math.random().toString(36).slice(2)}${end}`

test('turns notifications on, sends a test after a while and turns them off', async ({ page }) => {
  await subscribing(page, address())
  await keepPlaces(page, [KRAKOW])
  await signIn(page, somebody('Nina Nowak'))
  const card = page.getByRole('region', { name: 'Powiadomienia' })
  await card.getByRole('button', { name: 'Włącz na tym urządzeniu' }).click()
  await expect(card.getByText('Włączone na tym urządzeniu')).toBeVisible()
  await expect(card.getByRole('checkbox', { name: 'Kraków' })).toBeChecked()
  await expect(card.getByText('miasto Kraków')).toBeVisible()
  await expectNoAxeViolations(page)

  // What they are about is kept with the account.
  const saved = page.waitForResponse((answer) => answer.url().endsWith('/push/settings'))
  await card.getByRole('radio', { name: 'Od 2. stopnia' }).check()
  expect(await (await saved).json()).toMatchObject({ warnings: 2, weather: [] })
  const weather = page.waitForResponse((answer) => answer.url().endsWith('/push/settings'))
  await card.getByRole('checkbox', { name: 'Mróz' }).check()
  expect(await (await weather).json()).toMatchObject({ warnings: 2, weather: ['frost'] })
  await page.reload()
  await expect(card.getByRole('radio', { name: 'Od 2. stopnia' })).toBeChecked()
  await expect(card.getByRole('checkbox', { name: 'Mróz' })).toBeChecked()

  await card.getByRole('button', { name: 'Wyślij próbne powiadomienie' }).click()
  await expect(card.getByText('wyjdzie za 10 sekund')).toBeVisible()
  await expect(card.getByText('Wysłane.')).toBeVisible({ timeout: 15_000 })

  await card.getByRole('button', { name: 'Wyłącz' }).click()
  await expect(card.getByRole('button', { name: 'Włącz na tym urządzeniu' })).toBeVisible()
})

test('they go on when a session is lost, and end with a sign-out', async ({ page, context }) => {
  await subscribing(page, address())
  await keepPlaces(page, [KRAKOW])
  const person = somebody('Iga Wrona')
  await signIn(page, person)
  const card = page.getByRole('region', { name: 'Powiadomienia' })
  await card.getByRole('button', { name: 'Włącz na tym urządzeniu' }).click()
  await expect(card.getByText('Włączone na tym urządzeniu')).toBeVisible()

  // As after a month away: the cookie is gone, the browser is still subscribed.
  await context.clearCookies()
  await signIn(page, person)
  await expect(card.getByText('Włączone na tym urządzeniu')).toBeVisible()

  await page.getByRole('button', { name: 'Wyloguj', exact: true }).click()
  await expect(page.getByRole('heading', { name: person.name })).toHaveCount(0)
  await signIn(page, person)
  await expect(card.getByRole('button', { name: 'Włącz na tym urządzeniu' })).toBeVisible()
})

test('are offered under the warnings of a place', async ({ page }) => {
  await subscribing(page, address())
  await keepPlaces(page, [KRAKOW])
  const invitation = page.getByText('Chcesz dostać takie ostrzeżenie na telefon?')
  await page.goto(`/pl/place/${KRAKOW.id}`)
  await expect(invitation.getByRole('link')).toHaveText(['Załóż konto', 'zaloguj się'])

  await signIn(page, somebody('Ewa Sowa'))
  await page.goto(`/pl/place/${KRAKOW.id}`)
  await page.getByRole('link', { name: 'Ustaw powiadomienia' }).click()
  const heading = page.getByRole('heading', { name: 'Powiadomienia' })
  await expect(heading).toBeInViewport()
  await expect(page).toHaveURL(/\/pl\/account\/?#notifications$/)
})

test('says that they have ended when the push service knows the address no more', async ({
  page
}) => {
  await subscribing(page, address('gone'))
  await keepPlaces(page, [KRAKOW])
  await signIn(page, somebody('Olga Ptak'))
  const card = page.getByRole('region', { name: 'Powiadomienia' })
  await card.getByRole('button', { name: 'Włącz na tym urządzeniu' }).click()
  await card.getByRole('button', { name: 'Wyślij próbne powiadomienie' }).click()
  await expect(card.getByRole('alert')).toContainText('przestały działać na tym urządzeniu', {
    timeout: 15_000
  })
  await expect(card.getByRole('button', { name: 'Włącz na tym urządzeniu' })).toBeVisible()
})

test('the service worker shows what comes and opens its page', async ({ page, baseURL }) => {
  await visit(page)
  const session = await page.context().newCDPSession(page)
  const registered = new Promise<string>((resolve) =>
    session.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      if (registrations[0]) resolve(registrations[0].registrationId)
    })
  )
  await session.send('ServiceWorker.enable')
  const registrationId = await registered
  const worker = page.context().serviceWorkers()[0]!
  await worker.evaluate(() => {
    const scope = self as unknown as WorkerScope
    const show = scope.registration.showNotification.bind(scope.registration)
    scope.shown = 0
    scope.registration.showNotification = async (...args) => {
      await show(...args)
      scope.shown++
    }
  })
  let sent = 0
  /** Until it is shown: asked for its list while it shows one, Chromium loses that one. */
  const deliver = async (data: string) => {
    await session.send('ServiceWorker.deliverPushMessage', {
      origin: baseURL!,
      registrationId,
      data
    })
    const count = () => worker.evaluate(() => (self as unknown as WorkerScope).shown)
    await expect.poll(count).toBe(++sent)
  }
  const shown = () =>
    page.evaluate(async () => {
      const registration = await navigator.serviceWorker.ready
      return (await registration.getNotifications()).map(({ title, body, lang }) => ({
        title,
        body,
        lang
      }))
    })
  const navigate = `${baseURL}/pl/account/`
  const notification = { title: 'Ostrzeżenie', body: 'Silny mróz', lang: 'pl', navigate }
  await deliver(JSON.stringify({ web_push: 8030, notification }))
  expect(await shown()).toEqual([{ title: 'Ostrzeżenie', body: 'Silny mróz', lang: 'pl' }])

  // No test can tap a notification of the system: the service worker is told of a tap.
  const opened = await worker.evaluate(async () => {
    const scope = self as unknown as WorkerScope
    const urls: string[] = []
    Object.defineProperty(scope.clients, 'openWindow', {
      value: (url: string) => Promise.resolve(void urls.push(url))
    })
    const [notification] = await scope.registration.getNotifications()
    scope.dispatchEvent(
      new scope.NotificationEvent('notificationclick', { notification: notification! })
    )
    for (let i = 0; i < 50 && urls.length === 0; i++) await new Promise((r) => setTimeout(r, 20))
    return urls
  })
  expect(opened).toEqual([navigate])
  expect(await shown()).toEqual([])

  // Also for a message it cannot read: a browser punishes silence.
  await deliver('nonsense')
  expect(await shown()).toMatchObject([{ title: 'WeatherHub' }])
  await session.detach()
})

test('the service worker tells the API of a new address', async ({ page, context }) => {
  await visit(page)
  const told = context.waitForEvent('response', (one) => one.url().endsWith('/api/push/address'))
  const worker = context.serviceWorkers()[0]!
  await worker.evaluate(() => {
    const at = (endpoint: string) => {
      const keys = { p256dh: `B${'A'.repeat(86)}`, auth: 'A'.repeat(22) }
      return { endpoint, toJSON: () => ({ endpoint, keys }) }
    }
    const event = Object.assign(new Event('pushsubscriptionchange'), {
      oldSubscription: at('https://fcm.googleapis.com/fcm/send/before'),
      newSubscription: at('https://fcm.googleapis.com/fcm/send/after'),
      waitUntil: () => {}
    })
    ;(self as unknown as WorkerScope).dispatchEvent(event)
  })
  const answer = await told
  expect(JSON.parse(answer.request().postData()!)).toMatchObject({
    before: 'https://fcm.googleapis.com/fcm/send/before',
    target: { endpoint: 'https://fcm.googleapis.com/fcm/send/after' }
  })
  // From our own page as far as the API can tell; the key made up here is none.
  expect(answer.status()).toBe(400)
})
