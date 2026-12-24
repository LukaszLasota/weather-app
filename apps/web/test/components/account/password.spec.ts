import { mockNuxtImport, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp, useRouter } from '#imports'
import App from '~/app.vue'
import { apiError, sentTo } from '../../account-fixture'
import { expectNoAxeViolations } from '../../axe'

const { left } = vi.hoisted(() => ({ left: vi.fn() }))
mockNuxtImport('navigateTo', (original) => (to: unknown, options?: { external?: boolean }) => {
  if (options?.external) return left(to)
  return (original as (...args: unknown[]) => unknown)(to, options)
})

const PASSWORD = 'kawa z mlekiem'
const TOKEN = `x.${Buffer.from('{"email":"jan@example.com"}').toString('base64url')}.y`
let options: () => unknown
let answer: () => unknown
let sent: [string, unknown][] = []
registerEndpoint('/api/account/options', () => options())
registerEndpoint('/api/account', () => apiError(401, 'not_signed_in'))
for (const action of ['sign-up', 'sign-in', 'confirm', 'forgot', 'reset'])
  registerEndpoint(`/api/auth/password/${action}`, {
    method: 'POST',
    handler: async (event) => {
      sent.push([action, JSON.parse(await sentTo(event))])
      return answer()
    }
  })

beforeEach(() => {
  localStorage.clear()
  left.mockReset()
  sent = []
  options = () => ({ password: true, google: false, github: false, mail: 'ok' })
  answer = () => new Response(null, { status: 204 })
})
let unmount = () => {}
afterEach(async () => {
  unmount()
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

async function open(path: string, lang: 'pl' | 'en' = 'pl') {
  await useNuxtApp().$i18n.setLocale(lang)
  const wrapper = await mountSuspended(App, { route: `/${lang}${path}`, attachTo: document.body })
  unmount = () => wrapper.unmount()
  const main = wrapper.get('main')
  await vi.waitFor(() => expect(main.find('form').exists()).toBe(true))
  const box = (name: string) => main.get<HTMLInputElement>(`input[name="${name}"]`)
  const fill = async (values: Record<string, string>) => {
    for (const [name, value] of Object.entries(values)) await box(name).setValue(value)
  }
  const submit = () => main.get('form').trigger('submit')
  return { main, box, fill, submit }
}

describe('signing in with a password', () => {
  it('opens the account page anew', async () => {
    const { main, fill, submit } = await open('/account/sign-in')
    await fill({ email: 'jan@example.com', password: PASSWORD })
    await submit()
    // A second try while the first is on its way sends nothing.
    await submit()
    expect(main.text()).toContain('Loguję…')
    await vi.waitFor(() => expect(left).toHaveBeenCalledWith('/pl/account/'))
    const body = { lang: 'pl', email: 'jan@example.com', password: PASSWORD }
    expect(sent).toEqual([['sign-in', body]])
  })

  it('says what to correct, at the field, and goes there', async () => {
    const { main, box, fill, submit } = await open('/account/sign-in')
    expect(main.findAll('[aria-invalid]')).toEqual([])
    await fill({ email: 'jan@example.com' })
    await submit()
    await vi.waitFor(() => expect(document.activeElement).toBe(box('password').element))
    expect(box('email').attributes('aria-invalid')).toBeUndefined()
    const why = box('password').attributes('aria-describedby')!
    expect(main.get(`[id="${why}"]`).text()).toBe('Uzupełnij to pole.')
    await expectNoAxeViolations(document.body)
    await fill({ password: 'x' })
    expect(box('password').attributes('aria-invalid')).toBeUndefined()
    expect(sent).toEqual([])
  })

  it.each([
    [403, 'wrong_credentials', /się nie zgadza/],
    [403, 'email_not_confirmed', /czeka jeszcze na potwierdzenie/],
    [429, 'too_many_attempts', /Za dużo prób/],
    [503, 'accounts_unavailable', /chwilowo nie działają/]
  ])('stays, and says why: %i %s', async (status, code, text) => {
    answer = () => apiError(status, code)
    const { main, fill, submit } = await open('/account/sign-in')
    await fill({ email: 'jan@example.com', password: PASSWORD })
    await submit()
    await vi.waitFor(() => expect(main.get('[role="alert"]').text()).toMatch(text))
    expect(left).not.toHaveBeenCalled()
  })

  it('shows and hides the password', async () => {
    const { main, box } = await open('/account/sign-in')
    expect(box('password').attributes()).toMatchObject({
      type: 'password',
      autocomplete: 'current-password'
    })
    await main.get('button[aria-label="Pokaż hasło"]').trigger('click')
    expect(box('password').attributes('type')).toBe('text')
    await main.get('button[aria-label="Ukryj hasło"]').trigger('click')
    expect(box('password').attributes('type')).toBe('password')
  })
})

describe('creating an account', () => {
  it.each(['pl', 'en'] as const)('ends with a mail (%s)', async (lang) => {
    const { main, box, fill, submit } = await open('/account/sign-up', lang)
    expect(box('password').attributes('autocomplete')).toBe('new-password')
    await expectNoAxeViolations(document.body)
    const form = { name: 'Jan', email: 'jan@example.com', password: PASSWORD }
    await fill(form)
    await submit()
    await vi.waitFor(() => expect(main.find('form').exists()).toBe(false))
    expect(main.get('[role="alert"]').text()).toContain('jan@example.com')
    expect(document.activeElement).toBe(main.element)
    expect(sent).toEqual([['sign-up', { lang, ...form }]])

    // A typo in the address: back to the form, with what was in it.
    await main.get('button').trigger('click')
    expect(box('email').element.value).toBe('jan@example.com')
  })

  it.each([
    ['limited', /Dziś nie możemy wysłać/],
    ['failing', /może nie dojść/]
  ])('warns when our mail is %s', async (mail, text) => {
    options = () => ({ password: true, google: false, github: false, mail })
    const { main } = await open('/account/sign-up')
    await vi.waitFor(() => expect(main.get('[role="status"]').text()).toMatch(text))
  })
})

describe('a link from a mail', () => {
  it('confirms the address with the password, and leaves the address bar', async () => {
    const { main, fill, submit } = await open(`/account/confirm#token=${TOKEN}`)
    expect(main.text()).toContain('Adres: jan@example.com')
    await vi.waitFor(() => expect(useRouter().currentRoute.value.hash).toBe(''))
    await fill({ password: PASSWORD })
    await submit()
    await vi.waitFor(() => expect(left).toHaveBeenCalledWith('/pl/account/'))
    expect(sent).toEqual([['confirm', { token: TOKEN, password: PASSWORD }]])
  })

  it('sets a new password, also from a second link in the same tab', async () => {
    const { main, fill, submit } = await open('/account/new-password#token=first')
    await vi.waitFor(() => expect(useRouter().currentRoute.value.hash).toBe(''))
    await useRouter().push('/pl/account/new-password#token=second')
    await vi.waitFor(() => expect(useRouter().currentRoute.value.hash).toBe(''))
    await fill({ password: PASSWORD })
    await submit()
    await vi.waitFor(() => expect(main.text()).toContain('Hasło zostało zmienione'))
    expect(sent).toEqual([['reset', { token: 'second', password: PASSWORD }]])
    expect(main.find('form').exists()).toBe(false)
  })

  it.each(['/account/confirm', '/account/new-password'])('is needed for %s', async (path) => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await mountSuspended(App, { route: `/pl${path}`, attachTo: document.body })
    unmount = () => wrapper.unmount()
    const main = wrapper.get('main')
    await vi.waitFor(() =>
      expect(main.get('[role="alert"]').text()).toContain('tylko po otwarciu linku z maila')
    )
    expect(main.find('form').exists()).toBe(false)
  })
})

describe('a forgotten password', () => {
  it('sends a link, without saying whether there is an account', async () => {
    const { main, fill, submit } = await open('/account/forgot')
    await fill({ email: 'jan@example.com' })
    await submit()
    await vi.waitFor(() =>
      expect(main.get('[role="alert"]').text()).toContain('Jeśli adres jan@example.com ma konto')
    )
    expect(sent).toEqual([['forgot', { lang: 'pl', email: 'jan@example.com' }]])
  })
})
