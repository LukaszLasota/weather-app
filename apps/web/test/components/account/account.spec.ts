import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import App from '~/app.vue'
import { ACCOUNT_KEY, useAccountStore } from '~/stores/account'
import { accountFixture, apiError, sentTo } from '../../account-fixture'
import { expectNoAxeViolations } from '../../axe'

const { left } = vi.hoisted(() => ({ left: vi.fn() }))
mockNuxtImport('navigateTo', (original) => (to: unknown, options?: { external?: boolean }) => {
  if (options?.external) return left(to)
  return (original as (...args: unknown[]) => unknown)(to, options)
})

const ALL = { password: true, google: true, github: true }
let options: () => unknown
let account: () => unknown
let start: () => unknown
let sent: string[] = []
registerEndpoint('/api/account/options', () => options())
registerEndpoint('/api/account', () => account())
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
  options = () => ALL
  account = () => apiError(401, 'not_signed_in')
  start = () => ({ url: 'https://accounts.google.com/o/oauth2/v2/auth?state=x' })
})
afterEach(async () => {
  const store = useAccountStore()
  localStorage.clear()
  window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }))
  await vi.waitFor(() => expect(store.account).toBeNull())
  store.failure = null
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

async function open(path: string, lang: 'pl' | 'en' = 'pl') {
  await useNuxtApp().$i18n.setLocale(lang)
  const wrapper = await mountSuspended(App, { route: `/${lang}${path}`, attachTo: document.body })
  const main = wrapper.get('main')
  const buttons = () => main.findAll('button').map((button) => button.text())
  return { wrapper, main, buttons }
}

describe('the page to sign in', () => {
  it.each([
    ['pl', ['Kontynuuj z Google', 'Kontynuuj z GitHub']],
    ['en', ['Continue with Google', 'Continue with GitHub']]
  ] as const)('offers the ways that work now (%s)', async (lang, names) => {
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
    options = () => ({ ...ALL, google: false })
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
    expect(button.attributes('aria-label')).toBe('Twoje konto: Jan Kowalski')
    expect(button.text()).toBe('JK')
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
      src: '/api/account/avatar?of=account-1',
      alt: ''
    })
    await main.get('img').trigger('error')
    expect(main.find('img').exists()).toBe(false)
    expect(main.text()).toContain('JK')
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
