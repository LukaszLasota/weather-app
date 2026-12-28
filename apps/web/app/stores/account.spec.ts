import { registerEndpoint } from '@nuxt/test-utils/runtime'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { accountFixture, apiError } from '../../test/account-fixture'
import { useNuxtApp } from '#imports'
import { forgetAnswers } from '../composables/useServiceWorker'
import { ACCOUNT_KEY, useAccountStore } from './account'
import { useAccountSyncStore } from './account-sync'

vi.mock('../composables/useServiceWorker', async (original) => ({
  ...(await original<typeof import('../composables/useServiceWorker')>()),
  forgetAnswers: vi.fn()
}))

let answer: () => unknown
let asked = 0
registerEndpoint('/api/account', () => {
  asked++
  return answer()
})

const marker = () => JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? 'null') as unknown
/** What another tab leaves in the storage they share. */
function fromAnotherTab(value: unknown) {
  const newValue = JSON.stringify(value)
  localStorage.setItem(ACCOUNT_KEY, newValue)
  window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_KEY, newValue }))
}

// The app of the test environment has these stores too, and would follow the
// storage and ask along with the ones tested here.
beforeAll(() => {
  const pinia = useNuxtApp().$pinia as Parameters<typeof useAccountStore>[0]
  useAccountSyncStore(pinia).$dispose()
  useAccountStore(pinia).$dispose()
})
beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
  asked = 0
  vi.mocked(forgetAnswers).mockClear()
  answer = () => accountFixture()
})

// Or it would go on following the storage in the tests after its own.
afterEach(() => useAccountStore().$dispose())

describe('account store', () => {
  it('asks nothing in a browser nobody signed in to', async () => {
    const store = useAccountStore()
    await new Promise((resolve) => setTimeout(resolve, 20))
    expect(asked).toBe(0)
    expect(store.signedIn).toBe(false)
  })

  it('knows the person after a sign-in, and leaves a marker for the next visit', async () => {
    const store = useAccountStore()
    await store.load()
    expect(store.account).toEqual(accountFixture())
    expect(store.signedIn).toBe(true)
    expect(marker()).toMatchObject({ id: 'account-1' })
    expect(asked).toBe(1)
  })

  it('asks who it is when there is a marker, once', async () => {
    localStorage.setItem(ACCOUNT_KEY, '{"id":"account-1"}')
    const store = useAccountStore()
    expect(store.signedIn).toBe(true)
    await store.load()
    expect(store.account?.name).toBe('Jan Kowalski')
    expect(asked).toBe(1)
  })

  it('forgets the answers kept for offline in every tab once someone has signed out', async () => {
    fromAnotherTab({ id: 'account-1' })
    const store = useAccountStore()
    await store.load()
    expect(forgetAnswers).not.toHaveBeenCalled()
    fromAnotherTab(null)
    await vi.waitFor(() => expect(store.signedIn).toBe(false))
    await vi.waitFor(() => expect(forgetAnswers).toHaveBeenCalledOnce())
  })

  it.each(['{"id":7}', '7', '{', '[]'])('takes a broken marker for none: %s', (value) => {
    localStorage.setItem(ACCOUNT_KEY, value)
    expect(useAccountStore().signedIn).toBe(false)
  })

  it('is a guest again once the session has ended', async () => {
    localStorage.setItem(ACCOUNT_KEY, '{"id":"account-1"}')
    answer = () => apiError(401, 'not_signed_in')
    const store = useAccountStore()
    await store.load()
    expect(store.signedIn).toBe(false)
    expect(store.failure).toBeNull()
    expect(marker()).toBeNull()
  })

  it.each([
    ['accounts are down', () => apiError(503, 'accounts_unavailable'), 'unavailable'],
    ['the limit of requests', () => apiError(429, 'Too Many Requests'), 'rate_limited'],
    ['a 401 that is not ours', () => new Response('<p>No</p>', { status: 401 }), 'blocked'],
    ['the firewall', () => new Response('<p>No</p>', { status: 403 }), 'blocked'],
    ['a page in place of the answer', () => '<!doctype html>', 'unknown']
  ])('signs no one out for %s', async (_, reply, kind) => {
    localStorage.setItem(ACCOUNT_KEY, '{"id":"account-1"}')
    answer = reply
    const store = useAccountStore()
    await store.load()
    expect(store.signedIn).toBe(true)
    expect(store.failure?.kind).toBe(kind)
    expect(marker()).toMatchObject({ id: 'account-1' })

    answer = () => accountFixture()
    await store.load()
    expect(store.failure).toBeNull()
    expect(store.account?.id).toBe('account-1')
  })

  it.each([
    ['a sign-out', { id: 'account-1' }, null, () => apiError(401, 'not_signed_in'), null],
    ['a sign-in', null, { id: 'account-1' }, () => accountFixture(), 'Jan Kowalski']
  ])('asks again after %s in another tab while it waits', async (_, was, now, reply, name) => {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(was))
    let arrive = () => {}
    const early = was ? accountFixture() : apiError(401, 'not_signed_in')
    answer = () => new Promise((resolve) => (arrive = () => resolve(early)))
    const store = useAccountStore()
    const loaded = store.load()
    await vi.waitFor(() => expect(asked).toBe(1))
    fromAnotherTab(now)
    answer = reply
    arrive()
    await loaded
    expect(store.account?.name ?? null).toBe(name)
    if (now) expect(marker()).toMatchObject(now)
    else expect(marker()).toBeNull()
    expect(asked).toBe(2)
  })

  it('stays signed in when the same person signs in again in another tab', async () => {
    localStorage.setItem(ACCOUNT_KEY, '{"id":"account-1"}')
    let arrive = () => {}
    const early = apiError(401, 'not_signed_in')
    answer = () => new Promise((resolve) => (arrive = () => resolve(early)))
    const store = useAccountStore()
    const loaded = store.load()
    await vi.waitFor(() => expect(asked).toBe(1))
    // The other tab writes the marker that is already there: no event comes.
    answer = () => accountFixture()
    arrive()
    await loaded
    expect(store.account?.id).toBe('account-1')
    expect(marker()).toMatchObject({ id: 'account-1' })
    expect(asked).toBe(2)
  })

  it('gives the photo of each person a name of its own, which does not tell the account', async () => {
    answer = () => accountFixture({ image: '/api/account/avatar' })
    const store = useAccountStore()
    await store.load()
    const first = store.account?.image
    expect(first).toMatch(/^\/api\/account\/avatar\?of=[0-9a-f-]{36}$/)
    await store.load()
    expect(store.account?.image).toBe(first)

    answer = () => accountFixture({ id: 'account-2', image: '/api/account/avatar' })
    fromAnotherTab({ id: 'account-2' })
    await vi.waitFor(() => expect(store.account?.id).toBe('account-2'))
    expect(store.account?.image).toMatch(/\?of=[0-9a-f-]{36}$/)
    expect(store.account?.image).not.toBe(first)
  })

  it('forgets an outage once another tab has signed out', async () => {
    localStorage.setItem(ACCOUNT_KEY, '{"id":"account-1"}')
    answer = () => apiError(503, 'accounts_unavailable')
    const store = useAccountStore()
    await store.load()
    expect(store.failure).not.toBeNull()
    fromAnotherTab(null)
    await vi.waitFor(() => expect(store.failure).toBeNull())
    expect(store.signedIn).toBe(false)
  })

  it('follows a sign-out and a sign-in in another tab', async () => {
    const store = useAccountStore()
    await store.load()
    fromAnotherTab(null)
    await vi.waitFor(() => expect(store.account).toBeNull())
    expect(store.signedIn).toBe(false)

    answer = () => accountFixture({ id: 'account-2', name: 'Ada' })
    fromAnotherTab({ id: 'account-2' })
    await vi.waitFor(() => expect(store.account?.name).toBe('Ada'))
    expect(asked).toBe(2)
  })
})
