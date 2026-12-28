import { mockComponent, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { DashboardTile } from '@weatherhub/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import { clearSharedForecasts } from '~/composables/useForecast'
import { clearKnownCounties } from '~/composables/usePlaceWarnings'
import { ACCOUNT_KEY, useAccountStore } from '~/stores/account'
import { LAST_PLACE_KEY, PLACES_KEY } from '~/stores/places'
import { accountFixture, apiError } from '../../account-fixture'
import { expectNoAxeViolations } from '../../axe'
import { placeFixture, tileFixture } from '../../dashboard-fixture'
import { KRAKOW, OSLO, answerTiles, keep, kept, open, store } from '../../dashboard-page'
import { KRAKOW_COUNTY, warningsFixture } from '../../warnings-fixture'

// What a tile shows is in tiles.spec.ts; here only which tiles there are.
mockComponent('TileState', { template: '<div><slot /></div>' })

let account: () => unknown
let data: () => unknown
let calls: { warnings: number; counties: string[] }
registerEndpoint('/api/account', () => account())
registerEndpoint('/api/account/data', () => data())
registerEndpoint('/api/account/data', { method: 'PUT', handler: () => ({ version: 4 }) })
answerTiles()
registerEndpoint('/api/warnings', () => {
  calls.warnings++
  return warningsFixture([], { now: Date.now() })
})
registerEndpoint('/api/counties', (event: { path: string }) => {
  const query = new URL(event.path, 'http://x').searchParams
  calls.counties.push(query.get('lat')!)
  return {
    counties: query
      .get('lat')!
      .split(',')
      .map(() => KRAKOW_COUNTY)
  }
})

beforeEach(() => {
  clearSharedForecasts()
  clearKnownCounties()
  calls = { warnings: 0, counties: [] }
  account = () => apiError(401, 'not_signed_in')
  data = () => apiError(401, 'not_signed_in')
})
afterEach(async () => {
  const signedIn = useAccountStore()
  account = () => apiError(401, 'not_signed_in')
  localStorage.clear()
  window.dispatchEvent(new StorageEvent('storage', { key: null, newValue: null }))
  await vi.waitFor(() => expect(signedIn.account).toBeNull())
  signedIn.failure = null
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

describe('the first visit', () => {
  it('has nothing to start with until a place is known, and says where to find one', async () => {
    const { wrapper, main, text } = await open()
    expect(main.get('h1').text()).toBe('Dashboard')
    expect(main.get('h2').text()).toBe('Make a dashboard of your own')
    expect(main.findAll('button').map((button) => button.text())).toEqual(['Add the first tile'])
    expect(main.get('section a').attributes('href')).toBe('/en')
    expect(text()).toContain('The ready layout needs a place.')
    expect(main.find('[aria-busy="true"]').exists()).toBe(false)
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('offers a ready layout for the first saved place, and begins with it', async () => {
    store(PLACES_KEY, [KRAKOW, OSLO])
    store(LAST_PLACE_KEY, { ...OSLO, slug: '3143244-oslo' })
    const { wrapper, main, text, tiles } = await open('/pl/dashboard')
    expect(text()).toContain('Gotowy układ ma sześć kafelków')
    await main.get('button').trigger('click')
    expect(tiles().map((name) => name.replace(/ ?Kraków.*/, ''))).toEqual([
      'Teraz',
      'Na tle normy',
      '48 godzin',
      'Kilka dni',
      'Powietrze',
      'Ostrzeżenia'
    ])
    expect(text()).toContain('6 z 12 kafelków · układ zapisany w tej przeglądarce')
    // The button is gone: focus goes to the heading, and the change is said.
    expect(document.activeElement).toBe(main.get('h1').element)
    expect(main.get('[role="status"]').text()).toMatch(/6/)
    expect(kept()).toMatchObject({ owner: null, shared: null, tiles: { length: 6 } })
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('takes the place viewed last when none is saved; abroad without the warnings', async () => {
    store(LAST_PLACE_KEY, { ...OSLO, slug: '3143244-oslo' })
    const { wrapper, main, text, tiles } = await open()
    expect(main.get('button').text()).toBe('Start with a ready layout: Oslo')
    expect(text()).toContain('five tiles')
    await main.get('button').trigger('click')
    expect(tiles()).toHaveLength(5)
    expect(tiles().join()).not.toContain('Warnings')
    expect(calls).toEqual({ warnings: 0, counties: [] })
    wrapper.unmount()
  })

  it('comes back once the last tile has gone', async () => {
    store(PLACES_KEY, [KRAKOW])
    keep([])
    const { wrapper, main } = await open()
    expect(main.get('button').text()).toContain('Kraków')
    wrapper.unmount()
  })
})

describe('the board', () => {
  it('has the tiles in their order and asks for all the warnings once', async () => {
    keep([
      tileFixture('warnings', 1),
      tileFixture('river', 2, 'wide'),
      tileFixture('river', 3),
      { ...tileFixture('warnings', 4), place: { ...placeFixture(4), latitude: 51 } }
    ])
    const { wrapper, main, text, tiles } = await open('/pl/dashboard')
    expect(tiles().map((name) => name.replace(/ ?→/, ''))).toEqual([
      'OstrzeżeniaMiejsce 1',
      'RzekaMiejsce 2',
      'RzekaMiejsce 3',
      'OstrzeżeniaMiejsce 4'
    ])
    expect(main.get('ul').attributes('aria-label')).toBe('Kafelki')
    expect(text()).toContain('4 z 12 kafelków')
    expect(main.get('a[href="/pl/sources"]').text()).toBe('Więcej o danych')
    await vi.waitFor(() => expect(calls).toEqual({ warnings: 1, counties: ['50,51'] }))
    wrapper.unmount()
  })
})

describe('someone signed in, with no layout in this browser', () => {
  const tiles = [tileFixture('now', 1), tileFixture('air', 1)]
  const content = (id: string, dashboard: DashboardTile[] | null) => ({
    accountId: id,
    version: 3,
    places: [],
    settings: null,
    dashboard,
    saves: []
  })
  /** Each test is someone else: a tab remembers whose data it has read. */
  function signIn(id: string, dashboard: DashboardTile[] | null) {
    account = () => accountFixture({ id })
    data = () => content(id, dashboard)
    store(ACCOUNT_KEY, { id, copy: null })
  }

  it('waits for the account before it says there is none', async () => {
    let answer = (_: unknown) => {}
    signIn('waits', tiles)
    data = () => new Promise((resolve) => (answer = resolve))
    const page = await open()
    await vi.waitFor(() =>
      expect(page.text()).toContain('Checking whether your account has a dashboard already…')
    )
    expect(page.text()).not.toContain('Make a dashboard of your own')
    // Already there, so that the tiles come where their places are.
    const buttons = () => page.main.findAll('button').map((one) => one.attributes('disabled'))
    expect(buttons()).toEqual(['', ''])
    await vi.waitFor(() => {
      answer(content('waits', tiles))
      expect(page.tiles()).toHaveLength(2)
    })
    expect(buttons()).toEqual([undefined, undefined])
    expect(page.text()).toContain('2 of 12 tiles · layout saved in your account')
    page.wrapper.unmount()
  })

  it('waits also with an empty one here: another device may have filled it', async () => {
    let answer = (_: unknown) => {}
    signIn('empty', tiles)
    // What this browser and the account had in common: without it all is cleared first.
    const shared = { version: 2, places: [], settings: null }
    store(ACCOUNT_KEY, { id: 'empty', copy: { shared, sent: null } })
    data = () => new Promise((resolve) => (answer = resolve))
    store(DASHBOARD_KEY, { owner: 'empty', tiles: [], shared: [] })
    const page = await open()
    await vi.waitFor(() => expect(page.text()).toContain('Checking whether your account'))
    expect(page.text()).not.toContain('Make a dashboard of your own')
    await vi.waitFor(() => {
      answer(content('empty', tiles))
      expect(page.tiles()).toHaveLength(2)
    })
    page.wrapper.unmount()
  })

  it('has the focus on the heading after "Done", while the account is still being asked', async () => {
    signIn('slow', null)
    const shared = { version: 2, places: [], settings: null }
    store(ACCOUNT_KEY, { id: 'slow', copy: { shared, sent: null } })
    let answer = (_: unknown) => {}
    data = () => new Promise((resolve) => (answer = resolve))
    store(DASHBOARD_KEY, { owner: 'slow', tiles: [tileFixture('now', 1)], shared: null })
    const page = await open()
    const press = async (name: RegExp) => {
      const find = () => page.main.findAll('button').find((one) => name.test(label(one)))
      const label = (one: { attributes: (name: string) => string | undefined; text(): string }) =>
        one.attributes('aria-label') ?? one.text()
      await vi.waitFor(() => expect(find()).toBeDefined())
      await find()!.trigger('click')
    }
    await press(/^Change the layout/)
    await press(/^Remove/)
    await press(/^Done/)
    await vi.waitFor(() => expect(page.text()).toContain('Checking whether your account'))
    await vi.waitFor(() => expect(document.activeElement).toBe(page.main.get('h1').element))
    // All tests share the store: a request left open would hold up the next one.
    await vi.waitFor(() => {
      answer(content('slow', null))
      expect(page.text()).toContain('Make a dashboard of your own')
    })
    page.wrapper.unmount()
  })

  it('says it is in this browser until the account has it', async () => {
    signIn('saving', null)
    const page = await open()
    await vi.waitFor(() => expect(page.text()).toContain('The ready layout needs a place.'))
    store(PLACES_KEY, [KRAKOW])
    await vi.waitFor(() => expect(page.main.find('section button').exists()).toBe(true))
    await page.main.get('section button').trigger('click')
    expect(page.text()).toContain('6 of 12 tiles · layout saved in this browser')
    await vi.waitFor(() => expect(page.text()).toContain('layout saved in your account'), 3000)
    page.wrapper.unmount()
  })

  it('offers the start once the account is known to have none; its window goes with them', async () => {
    signIn('none', null)
    const page = await open()
    await vi.waitFor(() => expect(page.text()).toContain('Make a dashboard of your own'))
    const add = page.main.findAll('section button').at(-1)!
    expect(add.text()).toBe('Add the first tile')
    expect(add.attributes('aria-haspopup')).toBe('dialog')
    await add.trigger('click')
    expect(document.querySelector('[role="dialog"]')).not.toBeNull()
    // Signed out in another tab: a place picked in the window was theirs.
    account = () => apiError(401, 'not_signed_in')
    store(ACCOUNT_KEY, null)
    await vi.waitFor(() => expect(document.querySelector('[role="dialog"]')).toBeNull())
    page.wrapper.unmount()
  })

  it.each(['the account', 'its data'])(
    'says when %s could not be read, and asks again',
    async (what) => {
      const id = `down-${what}`
      signIn(id, tiles)
      const down = () => apiError(503, 'accounts_unavailable')
      if (what === 'the account') account = down
      else data = down
      const page = await open()
      await vi.waitFor(() => expect(page.text()).toContain('We could not check whether'))
      expect(page.text()).not.toContain('Make a dashboard of your own')
      account = () => accountFixture({ id })
      data = () => content(id, tiles)
      await page.main.get('[role="alert"] button').trigger('click')
      expect(document.activeElement).toBe(page.main.get('h1').element)
      expect(page.text()).toContain('Checking whether your account')
      await vi.waitFor(() => expect(page.tiles()).toHaveLength(2))
      page.wrapper.unmount()
    }
  )
})
