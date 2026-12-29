import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import AccountPush from '~/components/account/AccountPush.vue'
import AccountPushSettings from '~/components/account/AccountPushSettings.vue'
import { resumePush } from '~/composables/usePushResume'
import { usePlacesStore } from '~/stores/places'
import { apiError, sentTo } from '../../account-fixture'
import { expectNoAxeViolations } from '../../axe'
import { placeFixture } from '../../dashboard-fixture'
import { KRAKOW_COUNTY } from '../../warnings-fixture'

const KEY = 'BAECAw'
const SETTINGS = { places: [3094802], warnings: 1, weather: [] }
/** What the API says of this device and the account. */
const api = (more: object = {}) => ({
  publicKey: KEY,
  on: false,
  elsewhere: false,
  settings: null,
  ...more
})
const keyBytes = () => new Uint8Array([4, 1, 2, 3]).buffer
const done = () => new Response(null, { status: 204 })

let state: () => unknown
let answer: Record<'on' | 'off' | 'test' | 'resume', () => unknown>
let sent: [path: string, body: unknown][] = []
const taking = (path: string, method: 'PUT' | 'POST', reply: () => unknown) =>
  registerEndpoint(path, {
    method,
    handler: async (event) => {
      sent.push([path.replace('/api/account/push', ''), JSON.parse(await sentTo(event))])
      return reply()
    }
  })
registerEndpoint('/api/account/push', () => state())
taking('/api/account/push', 'PUT', () => answer.on())
taking('/api/account/push/off', 'POST', () => answer.off())
taking('/api/account/push/test', 'POST', () => answer.test())
taking('/api/account/push/settings', 'PUT', done)
taking('/api/account/push/resume', 'POST', () => answer.resume())
registerEndpoint('/api/account', () => apiError(503, 'accounts_unavailable'))
registerEndpoint('/api/counties', () => ({ counties: [KRAKOW_COUNTY] }))

/** The browser's side: what it has subscribed to, and what it says when asked. */
class Subscription {
  readonly options = { applicationServerKey: keyBytes(), userVisibleOnly: true }
  constructor(readonly endpoint: string) {}
  toJSON = () => ({ endpoint: this.endpoint, keys: { p256dh: 'p', auth: 'a' } })
  unsubscribe = vi.fn(() => {
    if (browser.subscription === this) browser.subscription = null
    return Promise.resolve(true)
  })
}
const browser = {
  subscription: null as Subscription | null,
  permission: 'default' as NotificationPermission,
  says: 'granted' as NotificationPermission,
  made: 0,
  refuses: false
}
const requestPermission = vi.fn(() => Promise.resolve((browser.permission = browser.says)))
const pushManager = {
  getSubscription: () => Promise.resolve(browser.subscription),
  subscribe: vi.fn(() => {
    if (browser.refuses) return Promise.reject(new DOMException('no', 'AbortError'))
    browser.subscription = new Subscription(`https://push.example/${++browser.made}`)
    return Promise.resolve(browser.subscription)
  })
}
function withPush() {
  vi.stubGlobal('PushManager', vi.fn())
  vi.stubGlobal('Notification', {
    get permission() {
      return browser.permission
    },
    requestPermission
  })
  const worker = { pushManager }
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { ready: Promise.resolve(worker), getRegistration: () => Promise.resolve(worker) }
  })
}
/** Turned on earlier, as both sides remember. */
function alreadyOn() {
  browser.permission = 'granted'
  browser.subscription = new Subscription('https://push.example/before')
  state = () => api({ on: true, settings: SETTINGS })
}

/** The API writes down what they are about, unless that was chosen already. */
const turnedOn =
  (settings: object = SETTINGS) =>
  () => {
    state = () => api({ on: true, settings })
    return done()
  }

beforeEach(() => {
  sent = []
  state = () => api()
  answer = { on: turnedOn(), off: done, test: done, resume: done }
  Object.assign(browser, {
    subscription: null,
    permission: 'default',
    says: 'granted',
    made: 0,
    refuses: false
  })
  pushManager.subscribe.mockClear()
  requestPermission.mockClear()
  usePlacesStore().replace([placeFixture(3094802, { pl: 'Kraków' })])
  withPush()
})
afterEach(async () => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'serviceWorker')
  Reflect.deleteProperty(navigator, 'standalone')
  await useNuxtApp().$i18n.setLocale('en')
})

async function open(lang: 'pl' | 'en' = 'pl', route = '/') {
  await useNuxtApp().$i18n.setLocale(lang)
  const wrapper = await mountSuspended(AccountPush, {
    props: { accountId: 'account-1' },
    attachTo: document.body,
    route
  })
  const button = (name: string) => wrapper.findAll('button').find((one) => one.text() === name)
  const status = () => wrapper.get('[role="status"]').text()
  const buttons = () => wrapper.findAll('button').map((one) => one.text())
  return { wrapper, button, buttons, status }
}
const ready = async (names: string[], lang?: 'pl' | 'en', route?: string) => {
  const page = await open(lang, route)
  await vi.waitFor(() => expect(page.buttons()).toEqual(names))
  return page
}
const ON = ['Wyślij próbne powiadomienie', 'Wyłącz']
const OFF = ['Włącz na tym urządzeniu']

describe('notifications on this device', () => {
  it('turns them on after a click, and keeps focus in the card', async () => {
    const { wrapper, button, buttons, status } = await ready(OFF)
    await expectNoAxeViolations(document.body)
    expect(requestPermission).not.toHaveBeenCalled()
    button(OFF[0]!)!.element.focus()
    button(OFF[0]!)!.element.click()
    // At once, not after a request: Safari asks only while it handles the tap.
    expect(requestPermission).toHaveBeenCalledOnce()
    await vi.waitFor(() => expect(status()).toBe('Powiadomienia są włączone.'))
    expect(pushManager.subscribe).toHaveBeenCalledExactlyOnceWith({
      userVisibleOnly: true,
      applicationServerKey: KEY
    })
    const target = { endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } }
    expect(sent).toEqual([['', { accountId: 'account-1', lang: 'pl', target }]])
    expect(buttons()).toEqual(ON)
    expect(wrapper.element.contains(document.activeElement)).toBe(true)
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('takes a new address each time: the one from before may be dead', async () => {
    const before = new Subscription('https://push.example/before')
    browser.subscription = before
    browser.permission = 'granted'
    const { wrapper, button, status } = await ready(OFF)
    await button(OFF[0]!)!.trigger('click')
    await vi.waitFor(() => expect(status()).toBe('Powiadomienia są włączone.'))
    expect(before.unsubscribe).toHaveBeenCalledOnce()
    expect(sent[0]![1]).toMatchObject({ target: { endpoint: 'https://push.example/1' } })
    wrapper.unmount()
  })

  it('says it when someone closes the question of the browser', async () => {
    browser.says = 'default'
    const { wrapper, button, buttons, status } = await ready(OFF)
    await button(OFF[0]!)!.trigger('click')
    await vi.waitFor(() => expect(status()).toContain('Bez twojej zgody'))
    expect(buttons()).toEqual(OFF)
    expect(sent).toEqual([])
    wrapper.unmount()
  })

  it('says where to allow them after a refusal, and notices when they are', async () => {
    browser.says = 'denied'
    const { wrapper, button, buttons } = await ready(OFF)
    await button(OFF[0]!)!.trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain('są zablokowane'))
    expect(buttons()).toEqual([])
    await expectNoAxeViolations(document.body)
    browser.permission = 'granted'
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(buttons()).toEqual(OFF))
    wrapper.unmount()
  })

  it('says when the browser would not', async () => {
    browser.refuses = true
    const { wrapper, button } = await ready(OFF)
    await button(OFF[0]!)!.trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toMatch(
        /^Nie udało się włączyć powiadomień.*Przeglądarka ich nie włączyła/s
      )
    )
    expect(sent).toEqual([])
    wrapper.unmount()
  })

  it('stays off when the API did not take the address, also after a look elsewhere', async () => {
    // On with keys that the site has no more: the API still knows the old address.
    alreadyOn()
    browser.subscription!.options.applicationServerKey = new Uint8Array([4, 9, 9, 9]).buffer
    answer.on = () => apiError(503, 'accounts_unavailable')
    const { wrapper, button, buttons } = await ready(OFF)
    await button(OFF[0]!)!.trigger('click')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(browser.subscription).toBeNull()
    document.dispatchEvent(new Event('visibilitychange'))
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(buttons()).toEqual(OFF)
    wrapper.unmount()
  })

  it('turns them off, here and in the browser', async () => {
    alreadyOn()
    const { unsubscribe } = browser.subscription!
    const { wrapper, button, buttons, status } = await ready(ON)
    await button('Wyłącz')!.trigger('click')
    await vi.waitFor(() => expect(status()).toBe('Powiadomienia są wyłączone.'))
    expect(sent).toEqual([['/off', { accountId: 'account-1' }]])
    expect(unsubscribe).toHaveBeenCalledOnce()
    expect(buttons()).toEqual(OFF)
    wrapper.unmount()
  })

  it.each([
    ['the browser has none', () => (browser.subscription = null)],
    ['the permission is gone', () => (browser.permission = 'default')],
    ['the site has other keys now', () => (state = () => api({ publicKey: 'BAAA', on: true }))]
  ])('are off when %s, whatever the API remembers', async (_, change) => {
    alreadyOn()
    change()
    const { wrapper } = await ready(OFF)
    wrapper.unmount()
  })

  it('speaks English too', async () => {
    alreadyOn()
    const { wrapper } = await ready(['Send a test notification', 'Turn off'], 'en')
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })
})

describe('what they are about', () => {
  const settingsShown = (text: string) => text.includes('Każda zmiana zapisuje się od razu')

  it('is said before they are turned on, and can be chosen after', async () => {
    const { wrapper, button } = await ready(OFF)
    expect(wrapper.text()).toContain('Na początek: wszystkie ostrzeżenia IMGW')
    expect(settingsShown(wrapper.text())).toBe(false)
    await button(OFF[0]!)!.trigger('click')
    await vi.waitFor(() => expect(settingsShown(wrapper.text())).toBe(true))
    const checked = wrapper.findAll<HTMLInputElement>('input').filter((one) => one.element.checked)
    expect(checked.map((one) => one.element.closest('label')!.textContent)).toEqual([
      expect.stringContaining('Kraków'),
      expect.stringContaining('Wszystkie')
    ])
    wrapper.unmount()
  })

  it('are those of the account when another device has chosen them meanwhile', async () => {
    const { wrapper, button } = await ready(OFF)
    answer.on = turnedOn({ ...SETTINGS, warnings: 3 })
    await button(OFF[0]!)!.trigger('click')
    const level = () =>
      wrapper
        .findAll<HTMLInputElement>('input[type="radio"]')
        .find((one) => one.element.checked)
        ?.element.closest('label')?.textContent
    await vi.waitFor(() => expect(level()).toContain('Tylko 3. stopień'))
    wrapper.unmount()
  })

  it('can be chosen here for another device', async () => {
    state = () => api({ elsewhere: true, settings: SETTINGS })
    const { wrapper } = await ready(OFF)
    expect(wrapper.text()).toContain('Przychodzą na inne twoje urządzenie')
    expect(wrapper.text()).not.toContain('Na początek')
    expect(settingsShown(wrapper.text())).toBe(true)
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('are read again on coming back: another device may have changed them', async () => {
    alreadyOn()
    const { wrapper } = await ready(ON)
    const level = (name: string) =>
      wrapper
        .findAll('label')
        .find((one) => one.text().startsWith(name))!
        .get<HTMLInputElement>('input').element.checked
    expect(level('Wszystkie')).toBe(true)
    state = () => api({ on: true, settings: { ...SETTINGS, warnings: 3 } })
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(level('Tylko 3. stopień')).toBe(true))
    wrapper.unmount()
  })

  it('are read once more when they change while the answer is on its way', async () => {
    alreadyOn()
    const { wrapper } = await ready(ON)
    const level = (name: string) =>
      wrapper
        .findAll('label')
        .find((one) => one.text().startsWith(name))!
        .get<HTMLInputElement>('input')
    const answers: ((body: unknown) => void)[] = []
    state = () => new Promise((resolve) => answers.push(resolve))
    document.dispatchEvent(new Event('visibilitychange'))
    for (const [i, name] of ['Od 2.', 'Tylko 3.'].entries()) {
      await vi.waitFor(() => expect(answers).toHaveLength(i + 1))
      await level(name).setValue()
      const settings = wrapper.getComponent(AccountPushSettings)
      await vi.waitFor(() => expect(settings.emitted('saved')).toHaveLength(i + 1))
      // From before that change: it is asked for again, and not shown meanwhile.
      answers[i]!(api({ on: true, settings: SETTINGS }))
      await vi.waitFor(() => expect(answers).toHaveLength(i + 2))
      expect(level(name).element.checked).toBe(true)
    }
    // Nor when there is no newer one.
    answers[2]!(apiError(503, 'accounts_unavailable'))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(level('Tylko 3.').element.checked).toBe(true)
    wrapper.unmount()
  })

  it('says once that a place is needed when another device gets them', async () => {
    usePlacesStore().replace([])
    state = () => api({ elsewhere: true, settings: SETTINGS })
    const { wrapper } = await open()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Przychodzą na inne twoje urządzenie'))
    expect(wrapper.text().split('Najpierw dodaj miejsce')).toHaveLength(2)
    wrapper.unmount()
  })

  it('needs a place first', async () => {
    usePlacesStore().replace([])
    const { wrapper, buttons } = await open()
    await vi.waitFor(() => expect(wrapper.text()).toContain('Najpierw dodaj miejsce'))
    expect(wrapper.get('a').attributes('href')).toMatch(/^\/pl\/?$/)
    expect(buttons()).toEqual([])
    wrapper.unmount()
  })
})

describe('someone who is back after a long absence', () => {
  /** This browser is subscribed, and the API has another session in mind. */
  const stillSubscribed = () => {
    alreadyOn()
    state = () => api({ elsewhere: true, settings: SETTINGS })
  }

  it('has them again, once the API knows what the browser is subscribed to', async () => {
    stillSubscribed()
    const { wrapper, buttons } = await ready(OFF)
    answer.resume = () => {
      state = () => api({ on: true, settings: SETTINGS })
      return done()
    }
    await resumePush('account-1')
    const target = { endpoint: 'https://push.example/before', keys: { p256dh: 'p', auth: 'a' } }
    expect(sent).toEqual([['/resume', { accountId: 'account-1', publicKey: KEY, target }]])
    await vi.waitFor(() => expect(buttons()).toEqual(ON))
    wrapper.unmount()
  })

  it('sends nothing without a subscription or the permission', async () => {
    await resumePush('account-1')
    stillSubscribed()
    browser.permission = 'default'
    await resumePush('account-1')
    vi.unstubAllGlobals()
    Reflect.deleteProperty(navigator, 'serviceWorker')
    await resumePush('account-1')
    expect(sent).toEqual([])
  })

  it('is told once more after a while when the API could not take it, as things are then', async () => {
    stillSubscribed()
    answer.resume = () => {
      if (sent.length > 1) return done()
      // They turn them on by hand meanwhile, which gives this browser another address.
      browser.subscription = new Subscription('https://push.example/after')
      return apiError(503, 'accounts_unavailable')
    }
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    try {
      const told = resumePush('account-1')
      await vi.waitFor(async () => {
        await vi.advanceTimersByTimeAsync(1000)
        expect(sent).toHaveLength(2)
      })
      await told
    } finally {
      vi.useRealTimers()
    }
    expect(sent[1]).toMatchObject([
      '/resume',
      { target: { endpoint: 'https://push.example/after' } }
    ])
  })

  it('keeps quiet when that is refused: someone else has signed in meanwhile', async () => {
    stillSubscribed()
    answer.resume = () => apiError(409, 'account_mismatch')
    await expect(resumePush('account-1')).resolves.toBeUndefined()
    expect(sent).toHaveLength(1)
  })
})

it('is scrolled to from a link to it, once it is there', async () => {
  const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {})
  const { wrapper } = await ready(OFF, 'pl', '/pl/account#notifications')
  const card = wrapper.get('#notifications').element
  await vi.waitFor(() => expect(scrolled.mock.contexts).toEqual([card]))
  expect(card.contains(document.activeElement)).toBe(true)
  wrapper.unmount()
  // Not without that link.
  const other = await ready(OFF)
  expect(scrolled).toHaveBeenCalledOnce()
  other.wrapper.unmount()
  scrolled.mockRestore()
})

describe('the test notification', () => {
  const press = async () => {
    alreadyOn()
    const page = await ready(ON)
    await page.button(ON[0]!)!.trigger('click')
    return page
  }

  it('says that there is time to close the app, then that it was sent', async () => {
    let send = () => {}
    answer.test = () => new Promise((resolve) => (send = () => resolve(done())))
    const { wrapper, button, status } = await press()
    await vi.waitFor(() => expect(sent).toEqual([['/test', { accountId: 'account-1' }]]))
    expect(status()).toContain('za 10 sekund')
    for (const one of wrapper.findAll('button'))
      expect(one.attributes('aria-disabled')).toBe('true')
    await button(ON[0]!)!.trigger('click')
    send()
    await vi.waitFor(() => expect(status()).toMatch(/^Wysłane\./))
    expect(sent).toHaveLength(1)
    expect(button(ON[0]!)!.attributes('aria-disabled')).toBeUndefined()
    wrapper.unmount()
  })

  it('does not call it a failure when the connection broke: it may have gone out', async () => {
    const ask = fetch
    const lost = vi.fn<typeof fetch>(() => Promise.reject(new TypeError('Failed to fetch')))
    vi.stubGlobal('fetch', (...args: Parameters<typeof fetch>) =>
      String(args[0]).endsWith('/test') ? lost(...args) : ask(...args)
    )
    const { wrapper, status } = await press()
    await vi.waitFor(() => expect(status()).toContain('Połączenie się przerwało'))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    // Asked for so that closing the app does not stop it.
    expect(lost.mock.calls[0]![1]).toMatchObject({ keepalive: true })
    wrapper.unmount()
  })

  it('offers to turn them on again when they have ended', async () => {
    answer.test = () => {
      state = () => api()
      return apiError(409, 'push_off')
    }
    const { wrapper, buttons } = await press()
    await vi.waitFor(() => expect(buttons()).toEqual(OFF))
    expect(wrapper.get('[role="alert"]').text()).toContain('przestały działać na tym urządzeniu')
    wrapper.unmount()
  })

  it.each([
    [502, 'push_failed', 'nie przyjął wiadomości'],
    [503, 'push_unavailable', 'teraz nie wysyła powiadomień'],
    [429, 'too_many_attempts', 'Za dużo prób']
  ])('explains a %i %s', async (status, code, text) => {
    answer.test = () => apiError(status, code)
    const { wrapper, buttons } = await press()
    await vi.waitFor(() => expect(wrapper.get('[role="alert"]').text()).toContain(text))
    expect(buttons()).toEqual(ON)
    wrapper.unmount()
  })
})

describe('where there are none', () => {
  it('is not on the page while the site sends none', async () => {
    state = () => api({ publicKey: null })
    const { wrapper } = await open()
    await vi.waitFor(() => expect(wrapper.find('section, article, h2').exists()).toBe(false))
    expect(wrapper.text()).toBe('')
    wrapper.unmount()
  })

  it.each([
    [false, 5, 'tylko w zainstalowanej aplikacji'],
    [undefined, 0, 'nie obsługuje powiadomień']
  ])('says why (standalone: %s)', async (standalone, touch, text) => {
    vi.unstubAllGlobals()
    Reflect.deleteProperty(window, 'PushManager')
    Object.defineProperty(navigator, 'standalone', { configurable: true, value: standalone })
    vi.spyOn(navigator, 'maxTouchPoints', 'get').mockReturnValue(touch)
    const { wrapper, buttons } = await open()
    await vi.waitFor(() => expect(wrapper.text()).toContain(text))
    expect(buttons()).toEqual([])
    await expectNoAxeViolations(document.body)
    vi.restoreAllMocks()
    wrapper.unmount()
  })

  it('offers to ask again when the API did not answer', async () => {
    state = () => apiError(503, 'accounts_unavailable')
    const { wrapper, button, buttons } = await ready(['Spróbuj ponownie'])
    expect(wrapper.get('[role="alert"]').text()).toContain('Nie udało się sprawdzić powiadomień')
    state = () => api()
    await button('Spróbuj ponownie')!.trigger('click')
    await vi.waitFor(() => expect(buttons()).toEqual(OFF))
    wrapper.unmount()
  })
})
