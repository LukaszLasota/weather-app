import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { DOMWrapper } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import App from '~/app.vue'
import { ACCOUNT_KEY, useAccountStore } from '~/stores/account'
import { accountFixture, apiError, askedFor, sentTo } from '../../account-fixture'
import { expectNoAxeViolations } from '../../axe'

const { left } = vi.hoisted(() => ({ left: vi.fn() }))
mockNuxtImport('navigateTo', (original) => (to: unknown, options?: { external?: boolean }) => {
  if (options?.external) return left(to)
  return (original as (...args: unknown[]) => unknown)(to, options)
})

/** The forms for a password have tests of their own, in password.spec.ts. */
const PROVIDERS = { password: false, google: true, github: true, mail: 'ok' }
let options: () => unknown
let account: () => unknown
let start: () => unknown
let sent: string[] = []
let methods: string[] = []
let data: Record<string, unknown> = {}
let refuse: Partial<Record<string, () => unknown>> = {}
const done = () => new Response(null, { status: 204 })
registerEndpoint('/api/account/options', () => options())
registerEndpoint('/api/account', () => account())
registerEndpoint('/api/account/data', () => data)
registerEndpoint('/api/account/data', {
  method: 'PUT',
  handler: () => refuse.save?.() ?? { version: 2 }
})
registerEndpoint(
  '/api/account/sign-in-methods',
  () =>
    refuse.methods?.() ?? {
      methods: methods.map((method) => ({ method, addedAt: '2026-12-24T12:00:00.000Z' }))
    }
)
const DEVICE = 'Firefox, Linux'
/** The list of devices has tests of its own, in devices.spec.ts. */
registerEndpoint('/api/account/sessions', () => ({
  sessions: [
    {
      id: 'session-1',
      device: DEVICE,
      signedInAt: `2026-12-${(account() as { id?: string }).id === 'account-2' ? 11 : 24}T12:00:00.000Z`,
      lastUsedAt: '2026-12-24T12:00:00.000Z',
      current: true
    }
  ]
}))
/** Notifications have tests of their own, in push.spec.ts. */
registerEndpoint('/api/account/push', () => ({ publicKey: null, on: false }))
registerEndpoint('/api/account/sign-in-methods/github', {
  method: 'DELETE',
  handler: (event) => {
    const refused = refuse.unlink?.()
    if (refused) return refused
    if (askedFor(event) !== (account() as { id?: string }).id)
      return apiError(409, 'account_mismatch')
    methods = methods.filter((method) => method !== 'github')
    return done()
  }
})
registerEndpoint('/api/account/sign-in-methods/google', {
  method: 'POST',
  handler: async (event) => {
    sent.push(await sentTo(event))
    return refuse.link?.() ?? { url: 'https://accounts.google.com/o/oauth2/v2/auth?state=link' }
  }
})
registerEndpoint('/api/auth/password/forgot', {
  method: 'POST',
  handler: async (event) => {
    sent.push(await sentTo(event))
    return refuse.forgot?.() ?? done()
  }
})
registerEndpoint('/api/account/export', () => refuse.export?.() ?? { account: account() })
/** Ends the session, unless it is told not to. */
const ending = (name: string) => () => {
  const refused = refuse[name]?.()
  if (refused) return refused
  account = () => apiError(401, 'not_signed_in')
  return done()
}
registerEndpoint('/api/auth/sign-out', { method: 'POST', handler: ending('signOut') })
registerEndpoint('/api/auth/sign-out-everywhere', { method: 'POST', handler: ending('signOut') })
registerEndpoint('/api/account', { method: 'DELETE', handler: ending('delete') })
registerEndpoint('/api/auth/sign-in/google', {
  method: 'POST',
  handler: async (event) => {
    sent.push(await sentTo(event))
    return start()
  }
})

beforeEach(() => {
  localStorage.clear()
  left.mockReset()
  sent = []
  methods = ['google', 'github']
  refuse = {}
  data = { accountId: 'account-1', version: 1, places: [], settings: null, saves: [] }
  options = () => PROVIDERS
  account = () => apiError(401, 'not_signed_in')
  start = () => ({ url: 'https://accounts.google.com/o/oauth2/v2/auth?state=x' })
})
afterEach(async () => {
  const store = useAccountStore()
  // Nor may a request still on its way sign anyone in again.
  account = () => apiError(401, 'not_signed_in')
  localStorage.clear()
  window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }))
  await vi.waitFor(() => expect(store.account).toBeNull())
  store.failure = null
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

/** The rows of the ways to sign in: the only other list has the one device. */
const ways = (main: DOMWrapper<Element>) =>
  main.findAll('li').filter((row) => !row.text().startsWith(DEVICE))

async function open(path: string, lang: 'pl' | 'en' = 'pl') {
  await useNuxtApp().$i18n.setLocale(lang)
  const wrapper = await mountSuspended(App, { route: `/${lang}${path}`, attachTo: document.body })
  const main = wrapper.get('main')
  const buttons = () => main.findAll('button').map((button) => button.text())
  return { wrapper, main, buttons }
}

describe('the page to sign in', () => {
  it.each([
    ['pl', ['Kontynuuj z Google', 'Kontynuuj z GitHub', 'Pokaż', 'Zaloguj się']],
    ['en', ['Continue with Google', 'Continue with GitHub', 'Show', 'Sign in']]
  ] as const)('offers the ways that work now (%s)', async (lang, names) => {
    options = () => ({ ...PROVIDERS, password: true })
    const { wrapper, buttons } = await open('/account/sign-in', lang)
    await vi.waitFor(() => expect(buttons()).toEqual(names))
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('leaves for the provider, with the language to come back in', async () => {
    const { wrapper, main, buttons } = await open('/account/sign-in')
    await vi.waitFor(() => expect(buttons()).toHaveLength(2))
    const google = main.get('button')
    await google.trigger('click')
    // A second click while leaving starts nothing.
    await google.trigger('click')
    expect(main.get('[role="status"]').text()).toBe('Otwieram stronę Google…')
    await vi.waitFor(() =>
      expect(left).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?state=x')
    )
    expect(sent).toEqual(['{"lang":"pl"}'])

    // "Back" shows the page as it was left: ready for another try.
    window.dispatchEvent(Object.assign(new Event('pageshow'), { persisted: true }))
    await vi.waitFor(() => expect(main.get('[role="status"]').text()).toBe(''))
    wrapper.unmount()
  })

  it.each([
    ['accounts are down', () => apiError(503, 'accounts_unavailable'), /chwilowo nie działają/],
    ['the firewall', () => new Response('<p>No</p>', { status: 403 }), /Zabezpieczenia serwera/],
    ['an address that is not safe to open', () => ({ url: 'javascript:alert(1)' }), /Coś poszło/]
  ])('stays, and says why: %s', async (_, reply, text) => {
    start = reply
    const { wrapper, main, buttons } = await open('/account/sign-in/?error=cancelled')
    await vi.waitFor(() => expect(buttons()).toHaveLength(2))
    await main.get('button').trigger('click')
    // In place of what brought the person here.
    await vi.waitFor(() => expect(main.get('[role="alert"]').text()).toMatch(text))
    expect(main.findAll('[role="alert"]')).toHaveLength(1)
    expect(left).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('does not take away someone who has gone to another page', async () => {
    let answer = () => {}
    start = () =>
      new Promise((resolve) => (answer = () => resolve({ url: 'https://accounts.google.com/' })))
    const { wrapper, main, buttons } = await open('/account/sign-in')
    await vi.waitFor(() => expect(buttons()).toHaveLength(2))
    await main.get('button').trigger('click')
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    await useNuxtApp().$router.push('/pl/privacy')
    await vi.waitFor(() => expect(main.get('h1').text()).toBe('Prywatność'))
    answer()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(left).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('says when no way works, and when that is not known', async () => {
    options = () => ({ password: false, google: false, github: false })
    const none = await open('/account/sign-in')
    await vi.waitFor(() => expect(none.main.text()).toContain('Logowanie jest teraz niedostępne'))
    none.wrapper.unmount()

    options = () => apiError(500, 'Internal Server Error')
    const { wrapper, main, buttons } = await open('/account/sign-in')
    await vi.waitFor(() => expect(buttons()).toEqual(['Spróbuj ponownie']))
    options = () => ({ ...PROVIDERS, google: false })
    main.get('button').element.focus()
    await main.get('button').trigger('click')
    expect(document.activeElement?.id).toBe('main')
    await vi.waitFor(() => expect(buttons()).toEqual(['Kontynuuj z GitHub']))
    wrapper.unmount()
  })

  it('says why someone came back, in our words only', async () => {
    const { wrapper, main } = await open('/account/sign-in/?error=email_taken')
    expect(main.get('[role="alert"]').text()).toContain('już istnieje')
    wrapper.unmount()
    const other = await open('/account/sign-in/?error=Call%20555-1234')
    expect(other.main.find('[role="alert"]').exists()).toBe(false)
    expect(other.main.text()).not.toContain('555')
    other.wrapper.unmount()
  })
})

describe('the account page', () => {
  it('shows who is signed in, also in the header', async () => {
    account = () => accountFixture()
    const { wrapper, main } = await open('/account')
    await vi.waitFor(() => expect(main.get('h2').text()).toBe('Jan Kowalski'))
    expect(main.text()).toContain('jan@example.com')
    expect(main.text()).toContain('Konto od 24 grudnia 2026')
    const button = wrapper.get('header a[href="/pl/account"]')
    expect(button.findAll('span').map((part) => part.text())).toContain('JK')
    expect(button.text()).toMatch(/^Twoje konto: Jan Kowalski/)
    // The initials are to be seen, so they are part of its name too.
    expect(button.find('[aria-hidden]').exists()).toBe(false)
    await expectNoAxeViolations(document.body)
    wrapper.unmount()

    const signIn = await open('/account/sign-in')
    expect(signIn.main.text()).toContain('jest już zalogowane konto: Jan Kowalski')
    signIn.wrapper.unmount()
  })

  it('falls back to initials when the photo does not load', async () => {
    account = () => accountFixture({ image: '/api/account/avatar' })
    const { wrapper, main } = await open('/account')
    await vi.waitFor(() => expect(main.find('img').exists()).toBe(true))
    expect(main.get('img').attributes()).toMatchObject({
      src: useAccountStore().account!.image!,
      alt: ''
    })
    await main.get('img').trigger('error')
    expect(main.find('img').exists()).toBe(false)
    expect(main.text()).toContain('JK')
    wrapper.unmount()
  })

  /** The page of someone signed in, with everything loaded. */
  async function openSignedIn(lang: 'pl' | 'en' = 'pl', path = '/account') {
    account = () => accountFixture()
    const page = await open(path, lang)
    const { main } = page
    await vi.waitFor(() => expect(ways(main).length).toBeGreaterThan(0))
    const click = (name: string) =>
      main
        .findAll('button')
        .find((button) => button.text() === name || button.attributes('aria-label') === name)!
        .trigger('click')
    /** In the dialog, which is outside the page. */
    const answer = (name: string) =>
      [...document.querySelectorAll<HTMLElement>('[role="alertdialog"] button')]
        .find((button) => button.textContent.trim() === name)!
        .click()
    return { ...page, click, answer }
  }

  it.each(['pl', 'en'] as const)(
    'has no axe violations with everything on it (%s)',
    async (lang) => {
      const { wrapper } = await openSignedIn(lang)
      await expectNoAxeViolations(document.body)
      wrapper.unmount()
    }
  )

  it('disconnects a provider, and says that its sessions go on', async () => {
    const { wrapper, main, click } = await openSignedIn()
    const button = main.get('button[aria-label="Odłącz GitHub"]')
    button.element.focus()
    await click('Odłącz GitHub')
    await vi.waitFor(() => expect(main.text()).toContain('Odłączono GitHub.'))
    expect(main.text()).toContain('użyj „Wyloguj wszędzie”')
    // The same button connects it again, and the last one left cannot go.
    expect(document.activeElement?.getAttribute('aria-label')).toBe('Połącz GitHub')
    expect(main.text()).toContain('Jedyny sposób logowania')
    wrapper.unmount()
  })

  it('believes the list more than an answer that did not come', async () => {
    refuse.unlink = () => {
      methods = ['google']
      return apiError(503, 'accounts_unavailable')
    }
    const { wrapper, main, click } = await openSignedIn()
    await click('Odłącz GitHub')
    await vi.waitFor(() => expect(main.text()).toContain('Odłączono GitHub.'))
    expect(main.text()).not.toContain('Nie udało się odłączyć')
    wrapper.unmount()
  })

  it('disconnects nothing from someone else who signed in here meanwhile', async () => {
    const { wrapper, main, click } = await openSignedIn()
    account = () => accountFixture({ id: 'account-2', name: 'Ada' })
    data = { ...data, accountId: 'account-2' }
    await click('Odłącz GitHub')
    await vi.waitFor(() => expect(main.get('h2').text()).toBe('Ada'))
    await vi.waitFor(() => expect(ways(main).length).toBeGreaterThan(0))
    expect(methods).toEqual(['google', 'github'])
    // The devices are Ada's too, not those of the page from before.
    await vi.waitFor(() => expect(main.text()).toContain('Zalogowano 11 gru 2026'))
    wrapper.unmount()
  })

  it('takes the list of someone else for no answer about its own', async () => {
    const { wrapper, main, click } = await openSignedIn()
    // Signed in is someone without GitHub, and who it is cannot be read now.
    account = () => apiError(503, 'accounts_unavailable')
    methods = ['google']
    await click('Odłącz GitHub')
    await vi.waitFor(() => expect(main.find('[role="alert"]').exists()).toBe(true))
    expect(main.text()).not.toContain('Odłączono GitHub')
    expect(main.find('button[aria-label="Odłącz GitHub"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('does not show a list it cannot read', async () => {
    refuse.methods = () => ({ methods: [{ method: 'google' }] })
    account = () => accountFixture()
    const { wrapper, main } = await open('/account')
    await vi.waitFor(() =>
      expect(main.text()).toContain('Nie udało się wczytać sposobów logowania')
    )
    wrapper.unmount()
  })

  it('says when it does not know what else can be connected', async () => {
    methods = ['google']
    options = () => apiError(503, 'accounts_unavailable')
    const { wrapper, main, click } = await openSignedIn()
    await vi.waitFor(() => expect(main.get('[role="alert"]').text()).toContain('Nie udało się'))
    expect(ways(main)[0]!.text()).toContain('Google')
    options = () => ({ password: false, google: true, github: true })
    await click('Spróbuj ponownie')
    await vi.waitFor(() => expect(ways(main)).toHaveLength(2))
    expect(main.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('leaves to connect a provider', async () => {
    methods = ['github']
    const { wrapper, click } = await openSignedIn()
    await click('Połącz Google')
    await vi.waitFor(() =>
      expect(left).toHaveBeenCalledWith('https://accounts.google.com/o/oauth2/v2/auth?state=link')
    )
    expect(sent).toEqual(['{"lang":"pl","accountId":"account-1"}'])
    wrapper.unmount()
  })

  it('sends a link for a new password to the address of the account', async () => {
    options = () => ({ ...PROVIDERS, password: true })
    const { wrapper, main, click } = await openSignedIn()
    await vi.waitFor(() => expect(main.text()).toContain('Bez hasła'))
    await expectNoAxeViolations(document.body)
    refuse.forgot = () => apiError(429, 'too_many_attempts')
    await click('Ustaw hasło')
    await vi.waitFor(() => expect(main.get('[role="alert"]').text()).toContain('Za dużo prób'))

    refuse = {}
    sent = []
    await click('Ustaw hasło')
    await vi.waitFor(() => expect(main.text()).toContain('idzie na jan@example.com'))
    expect(main.find('[role="alert"]').exists()).toBe(false)
    expect(sent).toEqual(['{"lang":"pl","email":"jan@example.com"}'])
    wrapper.unmount()
  })

  it('shows a password also while mail is switched off, but offers no change', async () => {
    methods = ['password']
    options = () => ({ ...PROVIDERS, google: false, github: false })
    const { wrapper, main } = await openSignedIn()
    expect(ways(main)[0]!.text()).toContain('E-mail i hasło')
    expect(ways(main)[0]!.text()).toContain('Dodano 24 grudnia 2026')
    expect(ways(main)[0]!.find('button').exists()).toBe(false)
    wrapper.unmount()
  })

  it('asks for a fresh sign-in when the API wants one', async () => {
    refuse.unlink = () => apiError(403, 'session_not_fresh')
    const { wrapper, main, click } = await openSignedIn()
    await click('Odłącz GitHub')
    await vi.waitFor(() => expect(main.find('[role="alert"]').exists()).toBe(true))
    expect(main.get('[role="alert"]').text()).toContain('wymaga logowania z ostatnich 10 minut')
    expect(main.get('[role="alert"] a').attributes('href')).toBe('/pl/account/sign-in')
    expect(main.find('button[aria-label="Odłącz GitHub"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('says why a provider was not connected', async () => {
    const { wrapper, main } = await openSignedIn('pl', '/account/?error=email_mismatch')
    expect(main.get('[role="alert"]').text()).toContain('inny adres e-mail')
    wrapper.unmount()
  })

  it.each([
    ['Wyloguj', 'Lista miejsc i pulpit zniknęły z tej przeglądarki'],
    ['Wyloguj wszędzie', 'Wylogowano na wszystkich urządzeniach']
  ])('signs out: %s', async (name, text) => {
    const { wrapper, main, click } = await openSignedIn()
    await click(name)
    await vi.waitFor(() => expect(main.get('[role="alert"]').text()).toContain(text))
    expect(document.activeElement?.id).toBe('main')
    expect(wrapper.get('header a[href="/pl/account/sign-in"]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('stays signed in when signing out did not work, and says so', async () => {
    refuse.signOut = () => apiError(503, 'accounts_unavailable')
    const { wrapper, main, click } = await openSignedIn()
    await click('Wyloguj')
    await vi.waitFor(() => expect(main.text()).toContain('Nie udało się wylogować'))
    expect(main.get('h2').text()).toBe('Jan Kowalski')
    wrapper.unmount()
  })

  it('asks before signing out loses changes', async () => {
    refuse.save = () => new Response('<h1>403</h1>', { status: 403 })
    const { wrapper, main, click } = await openSignedIn()
    await click('Wyloguj')
    await vi.waitFor(() => expect(main.text()).toContain('nie zapisały się na koncie'))
    expect(main.get('h2').text()).toBe('Jan Kowalski')
    await click('Wyloguj mimo to')
    await vi.waitFor(() => expect(main.text()).toContain('Lista miejsc i pulpit zniknęły'))
    wrapper.unmount()
  })

  it('deletes the account only after a yes', async () => {
    const { wrapper, main, click, answer } = await openSignedIn()
    await click('Usuń konto…')
    await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull())
    expect(document.querySelector('[role="alertdialog"]')!.textContent).toContain('jan@example.com')
    await vi.waitFor(() => expect(document.activeElement?.textContent.trim()).toBe('Anuluj'))
    // Only the dialog: that the page behind it is out of reach shows in a real
    // browser alone (e2e/tests/account.e2e.ts).
    await expectNoAxeViolations(document.querySelector('[role="alertdialog"]')!, { isolated: true })
    answer('Anuluj')
    await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull())
    expect(main.get('h2').text()).toBe('Jan Kowalski')

    await click('Usuń konto…')
    await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull())
    answer('Usuń konto')
    await vi.waitFor(() =>
      expect(main.get('[role="alert"]').text()).toBe('Konto i jego dane zostały usunięte.')
    )
    wrapper.unmount()
  })

  it('takes no yes meant for another account', async () => {
    refuse.save = () => new Response('<h1>403</h1>', { status: 403 })
    const { wrapper, main, click } = await openSignedIn()
    await click('Wyloguj')
    await vi.waitFor(() => expect(main.text()).toContain('nie zapisały się na koncie'))
    await click('Usuń konto…')
    await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull())
    // Someone else signs in, in another tab.
    account = () => accountFixture({ id: 'account-2', name: 'Ada' })
    data = { ...data, accountId: 'account-2' }
    await useAccountStore().load()
    await vi.waitFor(() => expect(main.get('h2').text()).toBe('Ada'))
    expect(main.text()).not.toContain('nie zapisały się na koncie')
    await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).toBeNull())
    wrapper.unmount()
  })

  it.each([
    [
      'no answer',
      () => apiError(503, 'accounts_unavailable'),
      'Nie wiemy, czy konto zostało usunięte'
    ],
    ['a refusal', () => apiError(403, 'session_not_fresh'), 'Konto nie zostało usunięte'],
    ['a refusal of the host', () => new Response('', { status: 403 }), 'Konto nie zostało usunięte']
  ])('is honest about a deletion that got %s', async (_, reply, text) => {
    refuse.delete = reply
    const { wrapper, main, click, answer } = await openSignedIn()
    await click('Usuń konto…')
    await vi.waitFor(() => expect(document.querySelector('[role="alertdialog"]')).not.toBeNull())
    answer('Usuń konto')
    await vi.waitFor(() => expect(main.get('[role="alert"]').text()).toContain(text))
    expect(main.get('h2').text()).toBe('Jan Kowalski')
    wrapper.unmount()
  })

  it('finds out that the session has ended meanwhile', async () => {
    const { wrapper, main, click } = await openSignedIn()
    account = refuse.unlink = () => apiError(401, 'not_signed_in')
    await click('Odłącz GitHub')
    await vi.waitFor(() => expect(main.text()).toContain('nikt nie jest zalogowany'))
    expect(main.find('button').exists()).toBe(false)
    expect(document.activeElement?.id).toBe('main')
    wrapper.unmount()
  })

  it('gives the data as a file', async () => {
    const files: Blob[] = []
    vi.spyOn(URL, 'createObjectURL').mockImplementation((file) => {
      files.push(file as Blob)
      return 'blob:x'
    })
    const clicked = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    const { wrapper, click } = await openSignedIn()
    await click('Pobierz dane')
    await vi.waitFor(() => expect(clicked).toHaveBeenCalled())
    expect(JSON.parse(await files[0]!.text())).toEqual({ account: accountFixture() })
    vi.restoreAllMocks()
    wrapper.unmount()
  })

  it.each([
    ['an error', () => apiError(503, 'accounts_unavailable')],
    ['a page of the host', () => new Response('<h1>Host</h1>')],
    ['the data of someone else', () => ({ account: accountFixture({ id: 'account-2' }) })]
  ])('makes no file of %s', async (_, reply) => {
    refuse.export = reply
    const made = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
    const { wrapper, main, click } = await openSignedIn()
    await click('Pobierz dane')
    await vi.waitFor(() => expect(main.text()).toContain('Nie udało się pobrać danych'))
    expect(made).not.toHaveBeenCalled()
    vi.restoreAllMocks()
    wrapper.unmount()
  })

  it('says when changes wait in the browser', async () => {
    refuse.save = () => apiError(503, 'accounts_unavailable')
    const { wrapper, main } = await openSignedIn()
    await vi.waitFor(() => expect(main.text()).toContain('Synchronizacja teraz nie działa'))
    wrapper.unmount()
  })

  it('sends a guest to sign in', async () => {
    const { wrapper, main } = await open('/account')
    await vi.waitFor(() => expect(main.text()).toContain('nikt nie jest zalogowany'))
    expect(main.get('a').attributes('href')).toBe('/pl/account/sign-in')
    wrapper.unmount()
  })

  it('does not take an outage for a sign-out', async () => {
    localStorage.setItem(ACCOUNT_KEY, '{"id":"account-1"}')
    account = () => apiError(503, 'accounts_unavailable')
    const { wrapper, main } = await open('/account')
    await vi.waitFor(() => expect(main.find('[role="alert"]').exists()).toBe(true))
    expect(main.get('[role="alert"]').text()).toContain('Nie udało się wczytać konta')
    account = () => accountFixture()
    main.get('button').element.focus()
    await main.get('button').trigger('click')
    expect(document.activeElement?.id).toBe('main')
    await vi.waitFor(() => expect(main.get('h2').text()).toBe('Jan Kowalski'))
    wrapper.unmount()
  })
})

describe('the note about the list', () => {
  const place = (id: number, names: { pl?: string; en?: string }) => ({
    id,
    names,
    admin1: null,
    country: null,
    latitude: 50,
    longitude: 20
  })

  it('tells what joined the account and what did not fit, until it is closed', async () => {
    const { wrapper } = await open('/privacy')
    useAccountStore().notice = {
      kind: 'joined',
      added: 3,
      dropped: [place(1, { pl: 'Kraków', en: 'Krakow' }), place(2, { en: 'London' })],
      replaced: true
    }
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    const note = wrapper.get('[role="alert"]')
    expect(note.text()).toContain('Miejsca dodane do konta z tej przeglądarki: 3.')
    expect(note.text()).toContain('Nie zmieściły się: Kraków, London.')
    expect(note.text()).toContain('Na Twoim koncie jest już pulpit')
    await expectNoAxeViolations(document.body)
    await note.get('button').trigger('click')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(document.activeElement?.id).toBe('main')
    wrapper.unmount()
  })

  it('tells of changes that were lost, without naming them', async () => {
    const { wrapper } = await open('/privacy', 'en')
    useAccountStore().notice = { kind: 'lost' }
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toContain('The session ended before')
    )
    await wrapper.get('[role="alert"] button').trigger('click')
    wrapper.unmount()
  })
})
