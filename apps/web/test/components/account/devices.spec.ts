import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { AccountSessions } from '@weatherhub/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import AccountDevices from '~/components/account/AccountDevices.vue'
import { resumePush } from '~/composables/usePushResume'
import { apiError, sentTo } from '../../account-fixture'
import { expectNoAxeViolations } from '../../axe'

type Session = AccountSessions['sessions'][number]
const session = (id: string, device: string | null, more: Partial<Session> = {}): Session => ({
  id,
  device,
  signedInAt: '2026-12-20T12:05:00.000Z',
  lastUsedAt: '2026-12-27T12:00:00.000Z',
  current: false,
  expired: false,
  ...more
})

let sessions: Session[] = []
let list: () => unknown
let end: (id: string) => unknown
let sent: string[] = []
registerEndpoint('/api/account/sessions', () => list())
registerEndpoint('/api/account/sessions/end', {
  method: 'POST',
  handler: async (event) => {
    const body = await sentTo(event)
    sent.push(body)
    return end((JSON.parse(body) as { sessionId: string }).sessionId)
  }
})
registerEndpoint('/api/account/push/resume', {
  method: 'POST',
  handler: () => {
    drop('phone')
    return new Response(null, { status: 204 })
  }
})
// Asked by the store when an answer says that someone else is signed in.
registerEndpoint('/api/account', () => apiError(503, 'accounts_unavailable'))

const drop = (id: string) => (sessions = sessions.filter((one) => one.id !== id))
beforeEach(() => {
  sent = []
  sessions = [
    session('this', 'Firefox, Linux', { current: true }),
    session('phone', 'Safari, iPhone'),
    session('old', null, { lastUsedAt: '2026-12-21T12:00:00.000Z' })
  ]
  list = () => ({ sessions })
  end = (id) => {
    drop(id)
    return new Response(null, { status: 204 })
  }
})
afterEach(async () => {
  document.body.innerHTML = ''
  vi.unstubAllGlobals()
  Reflect.deleteProperty(navigator, 'serviceWorker')
  await useNuxtApp().$i18n.setLocale('en')
})

async function open(lang: 'pl' | 'en' = 'pl') {
  await useNuxtApp().$i18n.setLocale(lang)
  const wrapper = await mountSuspended(AccountDevices, {
    props: { accountId: 'account-1' },
    attachTo: document.body
  })
  const rows = () => wrapper.findAll('li').map((row) => row.text())
  const button = (label: string) =>
    wrapper.findAll('button').find((one) => one.attributes('aria-label')?.startsWith(label))!
  return { wrapper, rows, button }
}
const opened = async (lang?: 'pl' | 'en') => {
  const page = await open(lang)
  await vi.waitFor(() => expect(page.rows()).toHaveLength(sessions.length))
  return page
}

/** This browser still has a subscription. */
function subscribed() {
  vi.stubGlobal('PushManager', vi.fn())
  vi.stubGlobal('Notification', { permission: 'granted' })
  const subscription = {
    options: { applicationServerKey: new Uint8Array([4, 1, 2, 3]).buffer },
    toJSON: () => ({ endpoint: 'https://push.example/1', keys: { p256dh: 'p', auth: 'a' } })
  }
  const pushManager = { getSubscription: () => Promise.resolve(subscription) }
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: { getRegistration: () => Promise.resolve({ pushManager }) }
  })
}

describe('the list of devices', () => {
  it('names each, marks this one, and offers to sign out the others', async () => {
    const { wrapper, rows } = await opened()
    expect(rows()[0]).toMatch(/^Firefox, LinuxZalogowano 20 gru 2026.*to urządzenie$/)
    expect(rows()[1]).toMatch(/^Safari, iPhone.*Ostatnio używane 27 gru 2026Wyloguj$/)
    expect(rows()[2]).toMatch(/^Nieznane urządzenie.*Ostatnio używane 21 gru 2026Wyloguj$/)
    const labels = wrapper.findAll('button').map((button) => button.attributes('aria-label'))
    expect(labels).toEqual([
      expect.stringMatching(/^Wyloguj: Safari, iPhone, zalogowano 20 grudnia 2026/),
      expect.stringMatching(/^Wyloguj: Nieznane urządzenie, zalogowano 20 grudnia 2026/)
    ])
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('speaks English too', async () => {
    const { wrapper, rows } = await opened('en')
    expect(rows()[1]).toMatch(/^Safari, iPhoneSigned in on Dec 20, 2026.*Sign out$/)
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('signs one out, says so, and keeps focus in the list', async () => {
    const { wrapper, rows, button } = await opened()
    button('Wyloguj: Safari').element.focus()
    await button('Wyloguj: Safari').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="status"]').text()).toContain('Wylogowano: Safari, iPhone.')
    )
    expect(sent).toEqual(['{"accountId":"account-1","sessionId":"phone"}'])
    expect(rows()).toHaveLength(2)
    expect(document.activeElement).toBe(wrapper.get('ul').element)
    wrapper.unmount()
  })

  it('turns off the notifications of one that is signed out after a long absence', async () => {
    sessions[1]!.expired = true
    const { wrapper, rows, button } = await opened()
    expect(rows()[1]).toMatch(/powiadomienia nadal na nie przychodzą\.Wyłącz powiadomienia$/)
    await expectNoAxeViolations(document.body)
    await button('Wyłącz powiadomienia: Safari, iPhone, zalogowano 20 grudnia').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="status"]').text()).toBe('Wyłączono powiadomienia: Safari, iPhone.')
    )
    expect(sent).toEqual(['{"accountId":"account-1","sessionId":"phone"}'])
    expect(rows()).toHaveLength(2)
    wrapper.unmount()
  })

  it('says so when that did not work', async () => {
    sessions[1]!.expired = true
    end = () => apiError(503, 'accounts_unavailable')
    const { wrapper, button } = await opened()
    await button('Wyłącz powiadomienia').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toContain('Nie udało się wyłączyć powiadomień')
    )
    wrapper.unmount()
  })

  it('does not go on showing the session that this browser had before a long absence', async () => {
    sessions[1]!.expired = true
    const { wrapper, rows } = await opened()
    subscribed()
    await resumePush('account-1')
    await vi.waitFor(() => expect(rows()).toHaveLength(2))
    expect(wrapper.text()).not.toContain('nadal na nie przychodzą')
    wrapper.unmount()
  })

  it('judges by the newest list when it is read again meanwhile', async () => {
    end = (id) => (drop(id), apiError(503, 'accounts_unavailable'))
    const { wrapper, rows, button } = await opened()
    subscribed()
    const answers: (() => void)[] = []
    list = () => new Promise((resolve) => answers.push(() => resolve({ sessions })))
    await button('Wyloguj: Nieznane').trigger('click')
    await vi.waitFor(() => expect(answers).toHaveLength(1))
    await resumePush('account-1')
    await vi.waitFor(() => expect(answers).toHaveLength(2))
    answers[0]!()
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(rows()).toHaveLength(3)
    answers[1]!()
    await vi.waitFor(() =>
      expect(wrapper.get('[role="status"]').text()).toContain('Wylogowano: Nieznane')
    )
    expect(rows()).toHaveLength(1)
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('sends one request for two clicks', async () => {
    let answer = () => {}
    end = (id) =>
      new Promise((resolve) => {
        answer = () => resolve((drop(id), new Response(null, { status: 204 })))
      })
    const { wrapper, button } = await opened()
    await button('Wyloguj: Safari').trigger('click')
    await button('Wyloguj: Nieznane').trigger('click')
    await vi.waitFor(() => expect(sent).toHaveLength(1))
    expect(wrapper.get('[role="status"]').text()).toBe('Wylogowuję: Safari, iPhone…')
    answer()
    await vi.waitFor(() =>
      expect(wrapper.get('[role="status"]').text()).toContain('Wylogowano: Safari')
    )
    expect(sent).toHaveLength(1)
    wrapper.unmount()
  })

  it('believes the list more than an answer that did not come', async () => {
    end = (id) => (drop(id), apiError(503, 'accounts_unavailable'))
    const { wrapper, button } = await opened()
    await button('Wyloguj: Safari').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain('Wylogowano: Safari, iPhone.'))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('says when a device is still signed in', async () => {
    end = () => apiError(503, 'accounts_unavailable')
    const { wrapper, rows, button } = await opened()
    await button('Wyloguj: Safari').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toContain('Nie udało się wylogować urządzenia')
    )
    expect(rows()).toHaveLength(3)
    expect(wrapper.text()).not.toContain('Wylogowano')
    wrapper.unmount()
  })

  it('takes the list of someone else for no answer about its own', async () => {
    end = () => {
      sessions = [session('ada', 'Edge, Windows', { current: true })]
      return apiError(409, 'account_mismatch')
    }
    const { wrapper, rows, button } = await opened()
    await button('Wyloguj: Safari').trigger('click')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toContain('zalogowano się już na inne konto')
    )
    expect(rows()).toHaveLength(3)
    wrapper.unmount()
  })

  it.each([
    ['that did not come', () => apiError(503, 'accounts_unavailable')],
    ['it cannot read', () => ({ sessions: [{ id: 'this', device: 7 }] })]
  ])('offers to read again a list %s', async (_, answer) => {
    list = answer
    const { wrapper, rows } = await open()
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toContain('Nie udało się wczytać listy urządzeń')
    )
    expect(rows()).toEqual([])
    list = () => ({ sessions })
    await wrapper.get('button').trigger('click')
    await vi.waitFor(() => expect(rows()).toHaveLength(3))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })
})
