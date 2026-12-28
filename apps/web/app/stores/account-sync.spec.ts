import { type SavedPlace, tileKey } from '@weatherhub/shared'
import { registerEndpoint } from '@nuxt/test-utils/runtime'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { accountFixture, apiError, askedFor, sentTo } from '../../test/account-fixture'
import { tileFixture as tile } from '../../test/dashboard-fixture'
import { withLocks } from '../../test/fake-locks'
import { ACCOUNT_KEY, useAccountStore } from './account'
import { useAccountSyncStore } from './account-sync'
import type { Remote } from '../utils/account-sync'
import { locked } from '../utils/locked'
import { DASHBOARD_KEY, useDashboardStore } from './dashboard'
import { LAST_PLACE_KEY, PLACES_KEY, usePlacesStore } from './places'
import { SETTINGS_KEY, useSettingsStore } from './settings'

const place = (id: number): SavedPlace => ({
  id,
  names: { pl: `Miejsce ${id}` },
  admin1: null,
  country: 'PL',
  latitude: 50,
  longitude: 20
})

/** The API as this browser sees it: who its cookie belongs to, and what each account has. */
const server = {
  who: 'account-1' as string | null,
  data: {} as Record<string, Remote>,
  log: [] as string[],
  /** Answers instead of the API, for the next requests to a path. */
  fail: {} as Record<string, (() => unknown)[]>
}
const empty = (accountId: string): Remote => ({
  accountId,
  version: 0,
  places: [],
  settings: null,
  dashboard: null,
  saves: []
})
const has = (id: string) => (server.data[id] ??= empty(id))
const listOf = (id: string) => has(id).places.map((saved) => saved.id)

function route(method: 'GET' | 'PUT' | 'POST' | 'DELETE', path: string, answer: Answer) {
  registerEndpoint(path, {
    method,
    handler: async (event) => {
      const name = `${method} ${path}`
      server.log.push(name)
      const failing = server.fail[name]?.shift()
      if (failing) return failing()
      if (server.who === null) return apiError(401, 'not_signed_in')
      return answer(server.who, await sentTo(event), askedFor(event))
    }
  })
}
type Answer = (who: string, body: string, asked: string | null) => unknown
function put(who: string, body: string) {
  const { accountId, saveId, version, places, settings, dashboard } = JSON.parse(body) as Remote & {
    saveId: string
  }
  const data = has(who)
  if (accountId !== who) return apiError(409, 'account_mismatch')
  if (version !== data.version) return apiError(409, 'version_conflict')
  const saves = [saveId, ...data.saves]
  server.data[who] = { ...data, version: version + 1, places, settings, saves }
  // Without one in the save, the account keeps what it has.
  if (dashboard !== undefined && data.dashboard !== undefined)
    server.data[who].dashboard = dashboard
  return { version: version + 1 }
}
const ended = () => {
  server.who = null
  return new Response(null, { status: 204 })
}
route('GET', '/api/account', (who) => accountFixture({ id: who }))
route('GET', '/api/account/data', (who) => has(who))
route('PUT', '/api/account/data', put)
route('POST', '/api/auth/sign-out', ended)
route('POST', '/api/auth/sign-out-everywhere', (who, body) =>
  (JSON.parse(body) as { accountId: string }).accountId === who
    ? ended()
    : apiError(409, 'account_mismatch')
)
route('DELETE', '/api/account', (who, _, asked) =>
  asked === who ? ended() : apiError(409, 'account_mismatch')
)

const stored = (key: string) => JSON.parse(localStorage.getItem(key) ?? 'null') as unknown
const storedPlaces = () => (stored(PLACES_KEY) as SavedPlace[]).map(({ id }) => id)
/** Longer than a change waits to be saved. */
const longEnough = () => new Promise((resolve) => setTimeout(resolve, 1_200))
/** What the host answers in place of our API. */
const hostPage = (status: number) => new Response('<h1>Host</h1>', { status })
const saves = () => server.log.filter((name) => name === 'PUT /api/account/data').length

/** This browser with a page open. */
function open() {
  setActivePinia(createPinia())
  const sync = useAccountSyncStore()
  sync.start()
  return {
    sync,
    account: useAccountStore(),
    places: usePlacesStore(),
    settings: useSettingsStore(),
    dashboard: useDashboardStore()
  }
}
let page: ReturnType<typeof open>
const close = () => {
  for (const store of Object.values(page)) store.$dispose()
}
const signOut = (options: { everywhere?: boolean; losing?: boolean } = {}) =>
  page.sync.signOut('account-1', options)
/** What another tab writes when someone signs in there; its storage events come later. */
function signInElsewhere(id: string, ...ids: number[]) {
  const shared = { version: 0, places: [], settings: null }
  localStorage.setItem(PLACES_KEY, JSON.stringify(ids.map(place)))
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ id, copy: { shared, sent: null } }))
  server.who = id
}
const show = (state: 'visible' | 'hidden') => {
  vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state)
  document.dispatchEvent(new Event('visibilitychange'))
}
/** Signed in, with these places here and in the account, and nothing to do. */
async function signedIn(...ids: number[]) {
  server.data['account-1'] = { ...empty('account-1'), version: 3, places: ids.map(place) }
  await page.account.load()
  await vi.waitFor(() => expect(storedPlaces()).toEqual(ids))
  await vi.waitFor(() => expect(page.sync.syncing).toBe(false))
  expect(listOf('account-1')).toEqual(ids)
  server.log = []
}

withLocks()
beforeEach(() => {
  localStorage.clear()
  Object.assign(server, { who: 'account-1', data: {}, log: [], fail: {} })
  page = open()
})
afterEach(() => {
  close()
  vi.restoreAllMocks()
})

describe('a first sign-in', () => {
  it('a guest sends nothing', async () => {
    page.places.add(place(1))
    show('visible')
    window.dispatchEvent(new Event('online'))
    show('hidden')
    await longEnough()
    expect(server.log).toEqual([])
  })

  it('joins the list of the guest with the account, and says so', async () => {
    page.places.add(place(1))
    page.places.add(place(2))
    server.data['account-1'] = {
      ...empty('account-1'),
      version: 5,
      places: [place(2), place(3)],
      settings: { temperatureUnit: 'f', windUnit: 'mph', theme: 'dark' }
    }
    await page.account.load()
    await vi.waitFor(() => expect(listOf('account-1')).toEqual([2, 3, 1]))
    expect(storedPlaces()).toEqual([2, 3, 1])
    expect(stored(SETTINGS_KEY)).toMatchObject({ temperatureUnit: 'f', theme: 'dark' })
    expect(page.account.notice).toEqual({ kind: 'joined', added: 1, dropped: [], replaced: false })
    await vi.waitFor(() => expect(page.sync.syncing).toBe(false))
    expect(server.log).toEqual([
      'GET /api/account',
      'GET /api/account/data',
      'PUT /api/account/data'
    ])
  })
})

describe('the note about the first join', () => {
  it('comes once, also when the save has to wait', async () => {
    page.places.add(place(1))
    server.fail['PUT /api/account/data'] = [() => apiError(503, 'accounts_unavailable')]
    await page.account.load()
    await vi.waitFor(() => expect(page.sync.failure).not.toBeNull())
    expect(page.account.notice).toEqual({ kind: 'joined', added: 1, dropped: [], replaced: false })
    page.account.notice = null
    await page.sync.sync(true)
    expect(listOf('account-1')).toEqual([1])
    expect(page.account.notice).toBeNull()
  })
})

describe('changes', () => {
  it('are kept when something else than our API says "OK"', async () => {
    await signedIn(1)
    server.fail['PUT /api/account/data'] = [() => hostPage(200)]
    page.places.add(place(2))
    await page.sync.sync()
    expect(page.sync.failure?.kind).toBe('unknown')
    expect(stored(ACCOUNT_KEY)).toMatchObject({ copy: { sent: { places: [place(1), place(2)] } } })
    page.places.add(place(3))
    await page.sync.sync()
    expect(listOf('account-1')).toEqual([1, 2, 3])
  })

  it('refused by the firewall do not stop the next ones', async () => {
    await signedIn(1)
    server.fail['PUT /api/account/data'] = [() => hostPage(403)]
    page.places.add(place(2))
    await page.sync.sync()
    expect(page.sync.failure?.kind).toBe('blocked')
    expect(stored(ACCOUNT_KEY)).toMatchObject({ copy: { sent: null } })
    expect(storedPlaces()).toEqual([1, 2])
  })

  it('sent before are not forgotten when only the second try is refused', async () => {
    await signedIn(1)
    server.fail['PUT /api/account/data'] = [
      () => apiError(503, 'accounts_unavailable'),
      () => hostPage(403)
    ]
    page.places.add(place(2))
    await page.sync.sync()
    await page.sync.sync()
    expect(page.sync.failure?.kind).toBe('blocked')
    expect(stored(ACCOUNT_KEY)).toMatchObject({ copy: { sent: { places: [place(1), place(2)] } } })
  })

  it('wait as long as the API asks to', async () => {
    await signedIn(1)
    const busy = () =>
      Response.json({ error: 'rate_limited' }, { status: 429, headers: { 'retry-after': '120' } })
    server.fail['PUT /api/account/data'] = [busy]
    page.places.add(place(2))
    await page.sync.sync()
    expect(page.sync.failure?.kind).toBe('rate_limited')
    page.places.add(place(3))
    window.dispatchEvent(new Event('online'))
    show('visible')
    await longEnough()
    expect(server.log).toEqual(['PUT /api/account/data'])
  })

  it('made while each of many saves is on its way all go through', async () => {
    await signedIn(1)
    let more = 2
    const during = () => {
      const { copy } = stored(ACCOUNT_KEY) as { copy: { sent: object } }
      if (more < 8) page.places.add(place(++more))
      return put('account-1', JSON.stringify({ accountId: 'account-1', ...copy.sent }))
    }
    server.fail['PUT /api/account/data'] = Array.from({ length: 7 }, () => during)
    page.places.add(place(2))
    await page.sync.sync()
    expect(page.sync.failure).toBeNull()
    expect(listOf('account-1')).toEqual([1, 2, 3, 4, 5, 6, 7, 8])
  })

  it('do not wait any longer once the API answers again', async () => {
    await signedIn(1)
    server.fail['GET /api/account/data'] = [
      () => Response.json({ error: 'x' }, { status: 429, headers: { 'retry-after': '120' } })
    ]
    await page.sync.sync(true)
    await page.sync.sync(true)
    expect(page.sync.failure).toBeNull()
    page.places.add(place(2))
    await vi.waitFor(() => expect(listOf('account-1')).toEqual([1, 2]), 3000)
  })

  it('that always lose to other devices stop trying for a while', async () => {
    await signedIn(1)
    const conflict = () => {
      const { version, places } = has('account-1')
      const more = [...places, place(100 + version)]
      server.data['account-1'] = { ...has('account-1'), version: version + 1, places: more }
      return apiError(409, 'version_conflict')
    }
    server.fail['PUT /api/account/data'] = Array.from({ length: 20 }, () => conflict)
    page.places.add(place(2))
    await page.sync.sync()
    expect(page.sync.failure).not.toBeNull()
    expect(saves()).toBe(5)
    await longEnough()
    expect(saves()).toBe(5)
    expect(storedPlaces()).toContain(2)
  })

  it('go to the account, a few at once', async () => {
    await signedIn(1)
    page.places.add(place(2))
    page.places.remove(1)
    page.settings.windUnit = 'ms'
    await vi.waitFor(() => expect(listOf('account-1')).toEqual([2]), 3000)
    expect(has('account-1').settings?.windUnit).toBe('ms')
    expect(saves()).toBe(1)
  })

  it('go at once when the tab is left', async () => {
    await signedIn(1)
    page.places.add(place(2))
    await Promise.resolve()
    show('hidden')
    await vi.waitFor(() => expect(listOf('account-1')).toEqual([1, 2]), 500)
  })

  it('made on another device come with the return to the tab, and win no place back', async () => {
    await signedIn(1, 2)
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000)
    server.data['account-1'] = { ...has('account-1'), version: 9, places: [place(2), place(3)] }
    show('visible')
    await vi.waitFor(() => expect(storedPlaces()).toEqual([2, 3]))
    await vi.waitFor(() => expect(page.sync.syncing).toBe(false))
    expect(saves()).toBe(0)
  })

  it('of two devices at once are joined', async () => {
    await signedIn(1)
    server.data['account-1'] = { ...has('account-1'), version: 9, places: [place(1), place(3)] }
    page.places.add(place(2))
    await page.sync.sync()
    expect(listOf('account-1')).toEqual([1, 3, 2])
    expect(storedPlaces()).toEqual([1, 3, 2])
  })

  it('wait in the browser during an outage, also for the next visit', async () => {
    await signedIn(1)
    server.fail['PUT /api/account/data'] = [() => apiError(503, 'accounts_unavailable')]
    page.places.add(place(2))
    await page.sync.sync()
    expect(page.sync.failure?.kind).toBe('unavailable')
    expect(listOf('account-1')).toEqual([1])
    close()
    page = open()
    await vi.waitFor(() => expect(listOf('account-1')).toEqual([1, 2]))
    expect(storedPlaces()).toEqual([1, 2])
  })

  it('a save whose answer got lost is not made twice, and brings nothing back', async () => {
    await signedIn(1)
    page.places.add(place(2))
    // It goes through, but the browser hears of an outage.
    server.fail['PUT /api/account/data'] = [
      () => {
        const { copy } = stored(ACCOUNT_KEY) as { copy: { sent: object } }
        put('account-1', JSON.stringify({ accountId: 'account-1', ...copy.sent }))
        return apiError(503, 'accounts_unavailable')
      }
    ]
    await page.sync.sync()
    expect(listOf('account-1')).toEqual([1, 2])
    page.places.remove(2)
    await page.sync.sync(true)
    expect(listOf('account-1')).toEqual([1])
    expect(storedPlaces()).toEqual([1])
  })

  it('the API will not take do not stop the next ones', async () => {
    await signedIn(1)
    server.fail['PUT /api/account/data'] = [() => apiError(400, 'Bad Request')]
    page.places.add(place(2))
    await page.sync.sync()
    expect(page.sync.failure?.kind).toBe('invalid')
    expect(stored(ACCOUNT_KEY)).toMatchObject({ copy: { sent: null } })
    page.places.remove(2)
    page.places.add(place(3))
    await page.sync.sync()
    expect(page.sync.failure).toBeNull()
    expect(listOf('account-1')).toEqual([1, 3])
  })

  it('a tab that missed a removal does not write the place back', async () => {
    await signedIn(1, 2)
    // Another tab removed place 1 and saved; its storage event has not come yet.
    localStorage.setItem(PLACES_KEY, JSON.stringify([place(2)]))
    page.places.add(place(3))
    expect(storedPlaces()).toEqual([2, 3])
    await page.sync.sync()
    expect(listOf('account-1')).toEqual([2, 3])
  })
})

describe('signing out', () => {
  it.each([false, true])('asks before it loses changes (everywhere: %s)', async (all) => {
    await signedIn(1)
    server.fail['PUT /api/account/data'] = [() => hostPage(403), () => hostPage(403)]
    page.places.add(place(2))
    expect(await signOut({ everywhere: all })).toMatchObject({ code: 'unsaved_changes' })
    expect(storedPlaces()).toEqual([1, 2])
    expect(server.log.filter((name) => name.startsWith('POST'))).toEqual([])
    expect(await signOut({ everywhere: all, losing: true })).toBeNull()
    isCleared()
    // It has been said already.
    expect(page.account.notice).toBeNull()
  })

  it('does not sign out someone else who signed in here meanwhile', async () => {
    await signedIn(1)
    server.who = 'account-2'
    expect(await signOut({ everywhere: true })).toMatchObject({ code: 'account_mismatch' })
    expect(server.who).toBe('account-2')
    await vi.waitFor(() => expect(page.account.account?.id).toBe('account-2'))
  })

  const remember = () =>
    page.places.remember({ slug: '1-x', id: 1, lang: 'pl', name: 'X', latitude: 50, longitude: 20 })
  const isCleared = () => {
    expect(stored(ACCOUNT_KEY)).toBeNull()
    expect(storedPlaces()).toEqual([])
    expect(stored(LAST_PLACE_KEY)).toBeNull()
  }

  it.each([false, true])(
    'saves first, then leaves only the settings (everywhere: %s)',
    async (all) => {
      await signedIn(1)
      page.settings.theme = 'dark'
      remember()
      page.places.add(place(2))
      expect(await signOut({ everywhere: all })).toBeNull()
      expect(listOf('account-1')).toEqual([1, 2])
      isCleared()
      expect(stored(SETTINGS_KEY)).toMatchObject({ theme: 'dark' })
      expect(page.account.notice).toBeNull()
    }
  )

  it.each([false, true])(
    'does not end the session of whoever signed in before its turn (everywhere: %s)',
    async (everywhere) => {
      await signedIn(1)
      server.fail['GET /api/account/data'] = [
        () => {
          // Another tab has asked for the lock before the sign-out does.
          void locked(() => signInElsewhere('account-2', 7))
          return has('account-1')
        }
      ]
      expect(await signOut({ everywhere })).toMatchObject({ code: 'account_mismatch' })
      expect(server.who).toBe('account-2')
      expect(storedPlaces()).toEqual([7])
    }
  )

  it('looks for unsaved changes once more when it is its turn', async () => {
    await signedIn(1)
    server.fail['GET /api/account/data'] = [
      () => {
        // Another tab has asked for the lock before the sign-out does.
        void locked(() => localStorage.setItem(PLACES_KEY, JSON.stringify([place(1), place(2)])))
        return has('account-1')
      }
    ]
    expect(await signOut()).toMatchObject({ code: 'unsaved_changes' })
    expect(storedPlaces()).toEqual([1, 2])
    expect(server.who).toBe('account-1')
  })

  it.each([
    ['a sign-out', 'POST /api/auth/sign-out', () => signOut()],
    ['a deletion', 'DELETE /api/account', () => page.sync.deleteAccount('account-1')]
  ])('leaves the list of whoever signed in during %s', async (_, path, go) => {
    await signedIn(1)
    server.fail[path] = [
      () => {
        signInElsewhere('account-2', 7, 8)
        return new Response(null, { status: 204 })
      }
    ]
    expect(await go()).toBeNull()
    await vi.waitFor(() => expect(listOf('account-2')).toEqual([7, 8]))
    expect(storedPlaces()).toEqual([7, 8])
    expect(page.sync.ended).toBeNull()
  })

  it('tells whoever is on the page by then nothing of a deletion', async () => {
    await signedIn(1)
    server.fail['DELETE /api/account'] = [
      async () => {
        signInElsewhere('account-2', 7)
        window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_KEY }))
        await vi.waitFor(() => expect(page.account.account?.id).toBe('account-2'))
        return new Response(null, { status: 204 })
      }
    ]
    expect(await page.sync.deleteAccount('account-1')).toBeNull()
    expect(page.sync.ended).toBeNull()
    expect(storedPlaces()).toEqual([7])
  })

  it('tells of a deletion also when another tab has cleared the browser first', async () => {
    await signedIn(1)
    server.fail['DELETE /api/account'] = [
      () => {
        localStorage.clear()
        server.who = null
        return new Response(null, { status: 204 })
      }
    ]
    expect(await page.sync.deleteAccount('account-1')).toBeNull()
    await vi.waitFor(() => expect(page.account.account).toBeNull())
    expect(page.sync.ended).toBe('deleted')
  })

  it('that did not work changes nothing', async () => {
    await signedIn(1)
    server.fail['POST /api/auth/sign-out'] = [() => apiError(503, 'accounts_unavailable')]
    expect(await signOut()).toMatchObject({ kind: 'unavailable' })
    expect(page.account.signedIn).toBe(true)
    expect(storedPlaces()).toEqual([1])
  })

  it('a session that has ended elsewhere clears the browser and tells of lost changes', async () => {
    await signedIn(1)
    server.who = null
    page.places.add(place(2))
    await page.sync.sync()
    isCleared()
    expect(page.account.notice).toEqual({ kind: 'lost' })
    expect(listOf('account-1')).toEqual([1])
  })

  it('a deleted account leaves nothing behind', async () => {
    await signedIn(1)
    expect(await page.sync.deleteAccount('account-1')).toBeNull()
    isCleared()
    expect(page.account.notice).toBeNull()
    expect(page.sync.ended).toBe('deleted')
  })

  it('a deletion after the session has ended may have worked before', async () => {
    await signedIn(1)
    server.who = null
    expect((await page.sync.deleteAccount('account-1'))?.code).toBe('not_signed_in')
    isCleared()
    expect(page.sync.ended).toBe('unknown')
  })

  it('a deletion without an answer explains why the account is gone later', async () => {
    await signedIn(1)
    server.fail['DELETE /api/account'] = [
      () => {
        server.who = null
        return apiError(503, 'accounts_unavailable')
      }
    ]
    await page.sync.deleteAccount('account-1')
    expect(page.sync.ended).toBeNull()
    await page.sync.sync(true)
    isCleared()
    expect(page.sync.ended).toBe('unknown')
  })

  it('an account seen after such a deletion is not gone because of it', async () => {
    await signedIn(1)
    server.fail['DELETE /api/account'] = [() => apiError(503, 'accounts_unavailable')]
    await page.sync.deleteAccount('account-1')
    await page.sync.sync(true)
    server.who = null
    await page.sync.sync(true)
    isCleared()
    expect(page.sync.ended).toBeNull()
  })

  it.each([
    ['a page of the host', () => hostPage(200)],
    ['a no in JSON', () => Response.json(false)],
    ['an empty page', () => new Response('', { status: 200 })]
  ])('%s is not taken for a sign-out or a deletion', async (_, answer) => {
    await signedIn(1)
    server.fail['POST /api/auth/sign-out'] = [answer]
    server.fail['DELETE /api/account'] = [answer]
    expect(await signOut()).toMatchObject({ kind: 'unknown' })
    expect(await page.sync.deleteAccount('account-1')).toMatchObject({ kind: 'unknown' })
    expect(page.account.signedIn).toBe(true)
    expect(storedPlaces()).toEqual([1])
    expect(page.sync.ended).toBeNull()
  })

  it('a refused deletion is no reason for a later end of the session', async () => {
    await signedIn(1)
    server.fail['DELETE /api/account'] = [() => apiError(403, 'session_not_fresh')]
    await page.sync.deleteAccount('account-1')
    server.who = null
    await page.sync.sync(true)
    isCleared()
    expect(page.sync.ended).toBeNull()
  })

  it('a deletion without an answer leaves everything as it was', async () => {
    await signedIn(1)
    server.fail['DELETE /api/account'] = [() => apiError(503, 'accounts_unavailable')]
    expect((await page.sync.deleteAccount('account-1'))?.kind).toBe('unavailable')
    expect(storedPlaces()).toEqual([1])
    expect(page.account.signedIn).toBe(true)
  })
})

describe('someone else signs in', () => {
  beforeEach(() => {
    server.data['account-2'] = { ...empty('account-2'), version: 2, places: [place(7)] }
  })

  it('gets their own list, and nothing of the one before', async () => {
    await signedIn(1)
    server.who = 'account-2'
    await page.account.load()
    await vi.waitFor(() => expect(storedPlaces()).toEqual([7]))
    await vi.waitFor(() => expect(page.sync.syncing).toBe(false))
    expect(listOf('account-1')).toEqual([1])
    expect(listOf('account-2')).toEqual([7])
  })

  it('in another tab: a change here reaches neither account by mistake', async () => {
    await signedIn(1)
    server.who = 'account-2'
    page.places.add(place(2))
    await page.sync.sync()
    await vi.waitFor(() => expect(storedPlaces()).toEqual([7]))
    expect(listOf('account-1')).toEqual([1])
    expect(listOf('account-2')).toEqual([7])
    expect(page.account.account?.id).toBe('account-2')
  })

  it('in another tab: coming back here shows their list, joined with nothing', async () => {
    await signedIn(1)
    server.who = 'account-2'
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000)
    show('visible')
    await vi.waitFor(() => expect(storedPlaces()).toEqual([7]))
    await vi.waitFor(() => expect(page.sync.syncing).toBe(false))
    expect(listOf('account-2')).toEqual([7])
    expect(page.account.notice).toBeNull()
  })

  it('while this tab waits for an answer: it is not taken for theirs', async () => {
    await signedIn(1)
    server.fail['GET /api/account/data'] = [
      () => {
        signInElsewhere('account-2')
        return has('account-1')
      }
    ]
    await page.sync.sync(true)
    await vi.waitFor(() => expect(storedPlaces()).toEqual([7]))
    await vi.waitFor(() => expect(page.sync.syncing).toBe(false))
    expect(listOf('account-2')).toEqual([7])
    expect(listOf('account-1')).toEqual([1])
  })

  it('clearing cut short in another tab is finished in this one', async () => {
    await signedIn(1)
    localStorage.setItem(PLACES_KEY, JSON.stringify([place(9)]))
    localStorage.setItem(ACCOUNT_KEY, '{"id":"account-1","copy":null}')
    await page.sync.sync()
    expect(storedPlaces()).toEqual([1])
    page.places.add(place(2))
    await page.sync.sync()
    expect(listOf('account-1')).toEqual([1, 2])
  })

  it.each([
    ['its session has ended', null, []],
    ['someone else is signed in', 'account-2', [7]]
  ])('clearing cut short tells of no lost changes when %s', async (_, who, list) => {
    await signedIn(1)
    server.who = who
    localStorage.setItem(PLACES_KEY, JSON.stringify([place(9)]))
    localStorage.setItem(ACCOUNT_KEY, '{"id":"account-1","copy":null}')
    await page.sync.sync()
    await vi.waitFor(() => expect(page.account.id).toBe(who))
    await vi.waitFor(() => expect(page.account.account?.id ?? null).toBe(who))
    await vi.waitFor(() => expect(storedPlaces()).toEqual(list))
    expect(page.account.notice).toBeNull()
    expect(listOf('account-1')).toEqual([1])
  })

  it.each([
    ['before the marker went', '[]'],
    ['before the list went', JSON.stringify([place(9)])]
  ])('clearing cut short %s changes no account', async (_, left) => {
    await signedIn(1)
    close()
    localStorage.setItem(PLACES_KEY, left)
    localStorage.setItem(ACCOUNT_KEY, '{"id":"account-1","copy":null}')
    page = open()
    await vi.waitFor(() => expect(storedPlaces()).toEqual([1]))
    expect(listOf('account-1')).toEqual([1])
  })
})

describe('the dashboard', () => {
  const [mine, theirs] = [[tile('now'), tile('air', 2, 'wide')], [tile('river', 7)]]
  const kept = () => stored(DASHBOARD_KEY) as { owner: string; tiles: unknown } | null
  const idle = () => vi.waitFor(() => expect(page.sync.syncing).toBe(false))
  /** Signed in, with this dashboard here and in the account. */
  async function signedInWith(dashboard = mine) {
    // With settings, or the browser's would be on their way to it, and the change along.
    const settings = { ...page.settings.current }
    server.data['account-1'] = { ...empty('account-1'), version: 3, settings, dashboard }
    await page.account.load()
    await vi.waitFor(() => expect(page.dashboard.tiles).toEqual(dashboard))
    await idle()
    server.log = []
  }
  /** What a tab from before release 2.5.0 does to sign one person out, and another in. */
  function oldTabSignsIn(id: string | null, version = 0) {
    const shared = { version, places: [], settings: null }
    localStorage.setItem(PLACES_KEY, '[]')
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify(id && { id, copy: { shared, sent: null } }))
    server.who = id
    window.dispatchEvent(new StorageEvent('storage', { key: ACCOUNT_KEY }))
  }

  it('of a guest goes to an account without one', async () => {
    for (const one of mine) page.dashboard.add(one)
    await page.account.load()
    await vi.waitFor(() => expect(has('account-1').dashboard).toEqual(mine))
    await idle()
    expect(kept()).toEqual({ owner: 'account-1', tiles: mine, shared: mine })
    expect(page.account.notice).toBeNull()
  })

  it('of a guest gives way to the one in the account, and it is said with the rest', async () => {
    page.places.add(place(1))
    page.dashboard.add(tile('now'))
    server.data['account-1'] = { ...empty('account-1'), version: 2, dashboard: theirs }
    await page.account.load()
    await vi.waitFor(() => expect(page.dashboard.tiles).toEqual(theirs))
    await vi.waitFor(() => expect(listOf('account-1')).toEqual([1]))
    await idle()
    expect(has('account-1').dashboard).toEqual(theirs)
    const joined = { kind: 'joined', added: 1, dropped: [], replaced: true }
    expect(page.account.notice).toEqual(joined)
  })

  it('made on two devices at once: the first stays, and the news of the join too', async () => {
    page.places.add(place(1))
    page.dashboard.add(tile('now'))
    server.fail['PUT /api/account/data'] = [
      () => {
        server.data['account-1'] = { ...has('account-1'), version: 1, dashboard: theirs }
        return apiError(409, 'version_conflict')
      }
    ]
    await page.account.load()
    await vi.waitFor(() => expect(page.dashboard.tiles).toEqual(theirs))
    await idle()
    const joined = { kind: 'joined', added: 1, dropped: [], replaced: true }
    expect(page.account.notice).toEqual(joined)
  })

  it('on a new device comes from the account, and is not cleared by the first save', async () => {
    server.data['account-1'] = { ...empty('account-1'), version: 2, dashboard: theirs }
    page.places.add(place(1))
    await page.account.load()
    await vi.waitFor(() => expect(listOf('account-1')).toEqual([1]))
    expect(page.dashboard.tiles).toEqual(theirs)
    expect(has('account-1').dashboard).toEqual(theirs)
    expect(page.account.notice).toMatchObject({ added: 1, replaced: false })
  })

  it('goes to the account a moment after a change, once', async () => {
    await signedInWith()
    page.dashboard.move('air:2', 0)
    page.dashboard.remove('now:1')
    await vi.waitFor(() => expect(has('account-1').dashboard).toEqual([mine[1]]), 3000)
    await idle()
    expect(saves()).toBe(1)
    await longEnough()
    expect(server.log).toEqual(['PUT /api/account/data'])
  })

  it('changed on another device comes with the return to the tab', async () => {
    await signedInWith()
    vi.spyOn(Date, 'now').mockReturnValue(Date.now() + 60_000)
    server.data['account-1'] = { ...has('account-1'), version: 9, dashboard: theirs }
    show('visible')
    await vi.waitFor(() => expect(page.dashboard.tiles).toEqual(theirs))
    await idle()
    expect(saves()).toBe(0)
    expect(page.account.notice).toBeNull()
  })

  it('is asked about again when the same person signs in after a sign-out elsewhere', async () => {
    await signedInWith()
    expect(page.sync.hasRead).toBe(true)
    oldTabSignsIn(null)
    await vi.waitFor(() => expect(page.account.signedIn).toBe(false))
    let answer = () => {}
    const asked = new Promise<void>((resolve) => (answer = resolve))
    server.fail['GET /api/account/data'] = [() => asked.then(() => has('account-1'))]
    oldTabSignsIn('account-1')
    await vi.waitFor(() => expect(server.log).toContain('GET /api/account/data'))
    expect(page.account.signedIn).toBe(true)
    expect(page.sync.hasRead).toBe(false)
    answer()
    await vi.waitFor(() => expect(page.sync.hasRead).toBe(true))
    await idle()
    expect(page.dashboard.tiles).toEqual(mine)
  })

  it('is not written over by a name learnt here', async () => {
    await signedInWith()
    server.data['account-1'] = { ...has('account-1'), version: 9, dashboard: [mine[1]!] }
    page.places.setName(2, 'en', 'Place 2')
    await page.sync.sync()
    const names = { pl: 'Miejsce 2', en: 'Place 2' }
    expect(has('account-1').dashboard).toMatchObject([{ kind: 'air', place: { names } }])
    expect(page.dashboard.tiles).toHaveLength(1)
  })

  it('goes from the browser with the person', async () => {
    await signedInWith()
    page.dashboard.remove('now:1')
    expect(await signOut()).toBeNull()
    expect(has('account-1').dashboard).toEqual([mine[1]])
    expect(kept()).toBeNull()
    expect(page.dashboard.tiles).toBeNull()
  })

  it('left by a sign-out cut short changes no account', async () => {
    await signedInWith()
    close()
    localStorage.setItem(ACCOUNT_KEY, '{"id":"account-1","copy":null}')
    const { owner } = kept()!
    localStorage.setItem(DASHBOARD_KEY, JSON.stringify({ owner, tiles: theirs, shared: mine }))
    page = open()
    await vi.waitFor(() => expect(page.dashboard.tiles).toEqual(mine))
    await idle()
    expect(has('account-1').dashboard).toEqual(mine)
    expect(saves()).toBe(0)
  })

  it('is not lost without a question', async () => {
    await signedInWith()
    server.fail['PUT /api/account/data'] = [() => hostPage(403)]
    page.dashboard.remove('now:1')
    expect(await signOut()).toMatchObject({ code: 'unsaved_changes' })
    expect(page.dashboard.tiles).toEqual([mine[1]])
  })

  describe('with an API that keeps none (rolled back)', () => {
    const forgetful = () => {
      const { dashboard: _, ...rest } = has('account-1')
      server.data['account-1'] = rest
    }

    it('stays in the browser, and is not sent in circles', async () => {
      await signedInWith()
      const { dashboard } = has('account-1')
      forgetful()
      await page.sync.sync(true)
      page.dashboard.remove('now:1')
      page.places.add(place(1))
      await page.sync.sync()
      expect(page.sync.failure).toBeNull()
      expect(saves()).toBe(1)
      await longEnough()
      expect(saves()).toBe(1)
      expect(page.dashboard.tiles).toEqual([mine[1]])
      // Back again, it still has the old one: what changed meanwhile counts.
      server.data['account-1'] = { ...has('account-1'), dashboard: dashboard! }
      await page.sync.sync(true)
      expect(has('account-1').dashboard).toEqual([mine[1]])
      expect(page.dashboard.tiles).toEqual([mine[1]])
    })

    it.each([
      ['the first one is made here', null, () => page.dashboard.add(mine[0]!)],
      ['a name is learnt for one', mine, () => page.places.setName(1, 'en', 'Learnt')]
    ])('does not keep the tab asking after %s', async (_, dashboard, change) => {
      server.data['account-1'] = { ...empty('account-1'), version: 3, dashboard }
      await page.account.load()
      await idle()
      forgetful()
      await page.sync.sync(true)
      const asked = () => server.log.filter((name) => name.endsWith('/api/account/data')).length
      const before = asked()
      change()
      expect(page.dashboard.tiles).toHaveLength(dashboard?.length ?? 1)
      await longEnough()
      await longEnough()
      expect(asked()).toBe(before)
    })

    it('is not taken for saved when the first read of a visit has failed', async () => {
      await signedInWith()
      close()
      const { dashboard } = has('account-1')
      forgetful()
      server.fail['GET /api/account/data'] = [() => apiError(503, 'accounts_unavailable')]
      page = open()
      await vi.waitFor(() => expect(page.sync.failure).not.toBeNull())
      page.dashboard.remove('now:1')
      await page.sync.sync()
      server.data['account-1'] = { ...has('account-1'), dashboard: dashboard! }
      await page.sync.sync(true)
      expect(has('account-1').dashboard).toEqual([mine[1]])
    })
  })

  describe('and a tab from before it', () => {
    beforeEach(() => {
      server.data['account-2'] = { ...empty('account-2'), version: 2 }
    })

    it('that signs someone else in: they never get it', async () => {
      await signedInWith()
      oldTabSignsIn('account-2')
      await vi.waitFor(() => expect(page.account.account?.id).toBe('account-2'))
      await idle()
      expect(page.dashboard.tiles).toBeNull()
      expect(kept()).toBeNull()
      expect(has('account-2').dashboard).toBeNull()
      expect(has('account-1').dashboard).toEqual(mine)
    })

    it('that signs the person out while no newer tab is open: it goes with the next', async () => {
      await signedInWith()
      close()
      oldTabSignsIn(null)
      page = open()
      await vi.waitFor(() => expect(kept()).toBeNull())
      expect(page.dashboard.tiles).toBeNull()
      server.who = 'account-2'
      await page.account.load()
      await idle()
      expect(has('account-2').dashboard).toBeNull()
    })

    it('that signs someone else in after a guest: the read comes before any save', async () => {
      await signedInWith()
      await page.sync.signOut('account-1')
      for (const one of theirs) page.dashboard.add(one)
      server.data['account-2'] = { ...has('account-2'), dashboard: mine }
      const down = () => apiError(503, 'accounts_unavailable')
      // A read that fails is repeated once by itself.
      server.fail['GET /api/account/data'] = [down, down]
      oldTabSignsIn('account-2', 2)
      await vi.waitFor(() => expect(page.sync.failure).not.toBeNull())
      page.places.add(place(1))
      await page.sync.sync()
      expect(has('account-2').dashboard).toEqual(mine)
      expect(listOf('account-2')).toEqual([1])
      expect(page.dashboard.tiles).toEqual(mine)
    })

    /** What such a tab does when it reads the account: the version without the layout. */
    function oldTabReads(version: number) {
      const marker = stored(ACCOUNT_KEY) as { copy: { shared: object } }
      marker.copy.shared = { ...marker.copy.shared, version }
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify(marker))
    }

    it('that signs the same person in after a guest: the account keeps its own', async () => {
      await signedInWith()
      await page.sync.signOut('account-1')
      for (const one of theirs) page.dashboard.add(one)
      const down = () => apiError(503, 'accounts_unavailable')
      server.fail['GET /api/account/data'] = [down, down]
      oldTabSignsIn('account-1', 3)
      await vi.waitFor(() => expect(page.sync.failure).not.toBeNull())
      page.places.add(place(1))
      await page.sync.sync()
      expect(has('account-1').dashboard).toEqual(mine)
      expect(page.dashboard.tiles).toEqual(mine)
    })

    it('that reads the first dashboard, made elsewhere: it stays, and is shown here', async () => {
      server.data['account-1'] = { ...empty('account-1'), version: 3 }
      await page.account.load()
      await idle()
      const { version } = has('account-1')
      server.data['account-1'] = { ...has('account-1'), version: version + 1, dashboard: theirs }
      oldTabReads(version + 1)
      page.dashboard.add(mine[0]!)
      await page.sync.sync()
      expect(has('account-1').dashboard).toEqual(theirs)
      expect(page.dashboard.tiles).toEqual(theirs)
      expect(page.account.notice).toMatchObject({ kind: 'joined', replaced: true })
    })

    it('that reads a newer one: a name learnt here does not bring the older back', async () => {
      await signedInWith()
      const fewer = [mine[1]!]
      server.data['account-1'] = { ...has('account-1'), version: 4, dashboard: fewer }
      oldTabReads(4)
      const { id } = mine[1]!.place
      page.places.setName(id, 'en', 'Learnt')
      await page.sync.sync()
      expect(has('account-1').dashboard?.map(tileKey)).toEqual(fewer.map(tileKey))
      expect(has('account-1').dashboard?.[0]?.place.names.en).toBe('Learnt')
      expect(page.dashboard.tiles?.map(tileKey)).toEqual(fewer.map(tileKey))
    })

    it('and a layout the account refuses: it is not sent in circles', async () => {
      server.data['account-1'] = { ...empty('account-1'), version: 3 }
      await page.account.load()
      await idle()
      server.fail['PUT /api/account/data'] = Array.from(
        { length: 9 },
        () => () => apiError(400, 'invalid')
      )
      page.dashboard.add(mine[0]!)
      await longEnough()
      await longEnough()
      await longEnough()
      expect(server.fail['PUT /api/account/data']).toHaveLength(8)
      server.fail = {}
    })

    it('that takes in a newer version without it: the next save leaves the newer one', async () => {
      await signedInWith()
      server.data['account-1'] = { ...has('account-1'), version: 9, dashboard: theirs }
      oldTabReads(9)
      page.places.add(place(1))
      await page.sync.sync()
      expect(listOf('account-1')).toEqual([1])
      expect(has('account-1').dashboard).toEqual(theirs)
      await page.sync.sync(true)
      expect(page.dashboard.tiles).toEqual(theirs)
    })

    it('that repeats a save without it: the change still gets there', async () => {
      await signedInWith()
      server.fail['PUT /api/account/data'] = [() => apiError(503, 'accounts_unavailable')]
      page.dashboard.remove('now:1')
      await page.sync.sync()
      const marker = stored(ACCOUNT_KEY) as { copy: { sent: { dashboard?: unknown } | null } }
      expect(marker.copy.sent?.dashboard).toEqual([mine[1]])
      const { dashboard: _, ...old } = marker.copy.sent!
      put('account-1', JSON.stringify({ accountId: 'account-1', ...old }))
      marker.copy.sent = old
      localStorage.setItem(ACCOUNT_KEY, JSON.stringify(marker))
      expect(has('account-1').dashboard).toEqual(mine)
      await page.sync.sync(true)
      expect(has('account-1').dashboard).toEqual([mine[1]])
      expect(page.dashboard.tiles).toEqual([mine[1]])
    })
  })
})
