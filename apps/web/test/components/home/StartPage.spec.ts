import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { SavedPlace } from '@weatherhub/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useNuxtApp } from '#imports'
import App from '~/app.vue'
import { clearSharedForecasts } from '~/composables/useForecast'
import { clearAskedNames } from '~/composables/usePlaceName'
import { clearKnownCounties } from '~/composables/usePlaceWarnings'
import { ACCOUNT_KEY } from '~/stores/account'
import { useAccountSyncStore } from '~/stores/account-sync'
import { LAST_PLACE_KEY, PLACES_KEY, usePlacesStore } from '~/stores/places'
import { accountFixture, apiError, sentTo } from '../../account-fixture'
import { forecastFixture, krakow } from '../../forecast-fixture'
import { KRAKOW_COUNTY, warningFixture, warningsFixture } from '../../warnings-fixture'
import { expectNoAxeViolations } from '../../axe'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const saved = (id: number, name: string, latitude: number): SavedPlace => ({
  id,
  names: { pl: name },
  admin1: null,
  country: null,
  latitude,
  longitude: 20
})
const KRAKOW = saved(3094802, 'Kraków', 50.06)
const GDANSK = saved(3099434, 'Gdańsk', 54.35)
const LIZBONA = saved(2267057, 'Lizbona', 38.72)

/** Puts values in storage as another tab would, so the store picks them up. */
function store(key: string, value: unknown) {
  const raw = value === null ? null : JSON.stringify(value)
  if (raw === null) localStorage.removeItem(key)
  else localStorage.setItem(key, raw)
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: raw }))
}

let placeCalls: string[]
let placeName: (lang: string | null) => string
let warnings: () => Response
let countyCalls: string[]

beforeEach(() => {
  clearSharedForecasts()
  clearAskedNames()
  placeCalls = []
  clearKnownCounties()
  warnings = () => json(warningsFixture([], { now: Date.now() }))
  registerEndpoint('/api/warnings', () => warnings())
  countyCalls = []
  // Kraków's county, and another one for the others.
  registerEndpoint('/api/counties', (event: { path: string }) => {
    countyCalls.push(decodeURIComponent(new URL(event.path, 'http://x').search))
    const lats = new URL(event.path, 'http://x').searchParams.get('lat')!.split(',')
    const other = { code: '2261', name: 'Gdańsk', voivodeship: '22' }
    return json({ counties: lats.map((lat) => (lat === '50.06' ? KRAKOW_COUNTY : other)) })
  })
  placeName = () => 'Kraków'
  // Gdańsk's forecast fails; the others answer, each with its own temperature.
  registerEndpoint('/api/forecast', (event: { path: string }) => {
    const lat = new URL(event.path, 'http://x').searchParams.get('lat')
    if (lat === '54.35') return json({ error: 'source_unavailable' }, 503)
    return json(forecastFixture((f) => (f.current.temperature = lat === '38.72' ? 14.9 : 6.8)))
  })
  registerEndpoint('/api/places/3094802', (event: { path: string }) => {
    const lang = new URL(event.path, 'http://x').searchParams.get('lang')
    placeCalls.push(new URL(event.path, 'http://x').search)
    return json({ ...krakow, name: placeName(lang) })
  })
})

afterEach(async () => {
  store(ACCOUNT_KEY, null)
  store(PLACES_KEY, null)
  store(LAST_PLACE_KEY, null)
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

async function open(route = '/en') {
  return mountSuspended(App, { route, attachTo: document.body })
}

const cards = () => [...document.querySelectorAll<HTMLElement>('main ul > li')].slice(0, -1)
const nb = (text: string | null | undefined) => (text ?? '').replaceAll('\u00a0', ' ')

describe('start page', () => {
  it('marks a saved place with its most serious warning, asking once for all', async () => {
    const now = Date.now()
    warnings = () =>
      json(
        warningsFixture(
          [
            warningFixture({ id: '1', level: 1 }, now),
            warningFixture({ id: '2', level: 3, event: 'Burze z gradem' }, now)
          ],
          { now }
        )
      )
    store(PLACES_KEY, [GDANSK, KRAKOW, LIZBONA])
    const wrapper = await open()
    await vi.waitFor(() =>
      expect(cards()[1]!.querySelector('a')!.textContent).toContain(
        'Level 3 warning: Thunderstorms with hail'
      )
    )
    expect(cards()[0]!.textContent).not.toContain('warning')
    expect(cards()[2]!.textContent).not.toContain('warning')
    // Lisbon is not asked about.
    expect(countyCalls).toEqual(['?lat=54.35,50.06&lon=20,20'])
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('says from when the warnings are while IMGW does not answer', async () => {
    warnings = () => json(warningsFixture([], { stale: true, now: Date.now() }))
    store(PLACES_KEY, [KRAKOW])
    const wrapper = await open()
    await vi.waitFor(() =>
      expect(wrapper.get('main').text()).toMatch(/Warnings as of .+ IMGW is not answering/)
    )
    wrapper.unmount()
  })

  it('says that a warning may be missing when some of the list could not be read', async () => {
    warnings = () => json(warningsFixture([], { complete: false, now: Date.now() }))
    store(PLACES_KEY, [KRAKOW])
    const wrapper = await open()
    await vi.waitFor(() =>
      expect(wrapper.get('main').text()).toContain('Not all of IMGW’s weather warnings')
    )
    wrapper.unmount()
  })

  it('says when the warnings could not be checked, only with a place in Poland', async () => {
    warnings = () => json({ error: 'source_unavailable' }, 503)
    store(PLACES_KEY, [KRAKOW])
    const wrapper = await open()
    const message = 'The weather warnings for your places could not be checked.'
    await vi.waitFor(() => expect(wrapper.get('main').text()).toContain(message))
    store(PLACES_KEY, [LIZBONA])
    await vi.waitFor(() => expect(wrapper.get('main').text()).not.toContain(message))
    wrapper.unmount()
  })

  it('says the list is in the account only once the account has it', async () => {
    let saving = (): Promise<unknown> => Promise.resolve()
    registerEndpoint('/api/account', () => accountFixture())
    registerEndpoint('/api/account/data', {
      method: 'GET',
      handler: () => ({
        accountId: 'account-1',
        version: 1,
        places: [KRAKOW],
        settings: null,
        saves: []
      })
    })
    registerEndpoint('/api/account/data', {
      method: 'PUT',
      handler: async (event) => {
        const { version } = JSON.parse(await sentTo(event)) as { version: number }
        return (await saving()) ?? { version: version + 1 }
      }
    })
    store(PLACES_KEY, [KRAKOW])
    const wrapper = await open()
    const text = () => wrapper.get('main').text()
    const says = (what: string) => vi.waitFor(() => expect(text()).toContain(what), 5_000)
    await says('Saved in this browser (1 of 20).')
    store(ACCOUNT_KEY, { id: 'account-1' })
    await says('Saved in your account (1 of 20).')

    // A change waits a moment before it is sent, and then for its answer.
    let answer = () => {}
    const asked = vi.fn()
    saving = () => new Promise<void>((resolve) => (asked(), (answer = resolve)))
    usePlacesStore().replace([KRAKOW, GDANSK])
    await nextTick()
    expect(text()).toContain('Saved in this browser (2 of 20).')
    await vi.waitFor(() => expect(asked).toHaveBeenCalled(), 5_000)
    expect(text()).toContain('Saved in this browser (2 of 20).')
    answer()
    await says('Saved in your account (2 of 20).')

    saving = () => Promise.resolve(apiError(503, 'accounts_unavailable'))
    usePlacesStore().replace([GDANSK])
    await vi.waitFor(() => expect(useAccountSyncStore().failure).not.toBeNull(), 5_000)
    expect(text()).toContain('Saved in this browser (1 of 20).')

    usePlacesStore().replace([])
    await says('The list is saved in your account.')
    store(ACCOUNT_KEY, null)
    await says('The list stays in this browser.')
    wrapper.unmount()
  })

  it('shows the first place now and a card per place; a failing card keeps to itself', async () => {
    store(PLACES_KEY, [KRAKOW, GDANSK, LIZBONA])
    const wrapper = await open()
    await vi.waitFor(() => expect(nb(cards()[2]?.textContent)).toContain('14.9 °C'))
    expect(cards()).toHaveLength(3)
    expect(nb(cards()[0]!.textContent)).toContain('6.8 °C')
    await vi.waitFor(() =>
      expect(cards()[1]!.textContent).toContain('The data source is not responding right now.')
    )
    expect(cards()[1]!.querySelector('a')!.textContent).toContain('Gdańsk')
    expect(wrapper.get('main').text()).toContain('Saved in this browser (3 of 20).')

    const now = wrapper.get('main section')
    expect(now.get('h2').text()).toBe('Now in Kraków')
    expect(nb(now.text())).toContain('The first of your places')
    expect(now.get('a').attributes('href')).toBe('/en/place/3094802-krakow')
    expect(
      [...document.querySelectorAll('main ul > li button[aria-label]')].map((b) =>
        b.getAttribute('aria-label')
      )
    ).toEqual([
      'Remove Kraków from my places',
      'Remove Gdańsk from my places',
      'Remove Lizbona from my places'
    ])
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('says that newer data than those of now could not be had', async () => {
    registerEndpoint('/api/forecast', () => json(forecastFixture((f) => (f.meta.stale = true))))
    store(PLACES_KEY, [KRAKOW])
    const wrapper = await open()
    const now = wrapper.get('main section')
    await vi.waitFor(() => expect(now.text()).toMatch(/· Data from: .*\d{1,2}:\d{2}.*newer/i))
    wrapper.unmount()
  })

  it('asks once for a name missing in this language and keeps it', async () => {
    placeName = (lang) => (lang === 'en' ? 'Cracow' : 'Kraków')
    store(PLACES_KEY, [KRAKOW])
    const wrapper = await open()
    await vi.waitFor(() => expect(cards()[0]?.textContent).toContain('Cracow'))
    // The now card and the place's card want the same name: one request.
    expect(placeCalls).toEqual(['?lang=en'])
    expect(usePlacesStore().places[0]!.names).toEqual({ pl: 'Kraków', en: 'Cracow' })
    expect(wrapper.get('main section h2').text()).toBe('Now in Cracow')
    wrapper.unmount()
  })

  it('asks for a name again after a language change, once per language', async () => {
    placeName = (lang) => (lang === 'en' ? 'Cracow' : 'Kraków')
    store(PLACES_KEY, [KRAKOW])
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await open('/pl')
    await vi.waitFor(() => expect(nb(cards()[0]?.textContent)).toContain('6,8 °C'))
    expect(placeCalls).toEqual([])
    await useNuxtApp().$i18n.setLocale('en')
    await vi.waitFor(() => expect(cards()[0]!.textContent).toContain('Cracow'))
    expect(placeCalls).toEqual(['?lang=en'])
    await useNuxtApp().$i18n.setLocale('pl')
    await vi.waitFor(() => expect(cards()[0]!.textContent).toContain('Kraków'))
    // Both names are kept now: no more questions.
    await useNuxtApp().$i18n.setLocale('en')
    await nextTick()
    expect(placeCalls).toEqual(['?lang=en'])
    expect(usePlacesStore().places[0]!.names).toEqual({ pl: 'Kraków', en: 'Cracow' })
    wrapper.unmount()
  })

  it('asks again for a name whose lookup failed', async () => {
    let fail = true
    placeName = (lang) => {
      if (lang === 'en' && fail) throw new Error('down')
      return lang === 'en' ? 'Cracow' : 'Kraków'
    }
    store(PLACES_KEY, [KRAKOW])
    const wrapper = await open('/en')
    await vi.waitFor(() => expect(placeCalls).toEqual(['?lang=en']))
    expect(cards()[0]!.textContent).toContain('Kraków')
    fail = false
    await useNuxtApp().$i18n.setLocale('pl')
    await useNuxtApp().$i18n.setLocale('en')
    await vi.waitFor(() => expect(cards()[0]!.textContent).toContain('Cracow'))
    expect(placeCalls).toEqual(['?lang=en', '?lang=en'])
    wrapper.unmount()
  })

  it('asks again for a place removed during its lookup and added back', async () => {
    let answer!: () => void
    placeName = (lang) => (lang === 'en' ? 'Cracow' : 'Kraków')
    registerEndpoint('/api/places/3094802', async (event: { path: string }) => {
      placeCalls.push(new URL(event.path, 'http://x').search)
      if (placeCalls.length === 1) await new Promise<void>((resolve) => (answer = resolve))
      return json({ ...krakow, name: 'Cracow' })
    })
    store(PLACES_KEY, [KRAKOW])
    const wrapper = await open('/en')
    await vi.waitFor(() => expect(placeCalls).toHaveLength(1))
    store(PLACES_KEY, [])
    answer()
    // The answer comes for a place no longer saved; let it settle (it only
    // has to be handled before the place comes back).
    await new Promise((resolve) => setTimeout(resolve, 100))
    store(PLACES_KEY, [KRAKOW])
    await vi.waitFor(() => expect(cards()[0]?.textContent).toContain('Cracow'))
    expect(placeCalls).toHaveLength(2)
    wrapper.unmount()
  })

  it('asks again for a place removed after its lookup and added back', async () => {
    placeName = (lang) => (lang === 'en' ? 'Cracow' : 'Kraków')
    store(PLACES_KEY, [KRAKOW])
    const wrapper = await open('/en')
    await vi.waitFor(() => expect(cards()[0]?.textContent).toContain('Cracow'))
    store(PLACES_KEY, [])
    await nextTick()
    // Added back elsewhere with its Polish name only.
    store(PLACES_KEY, [KRAKOW])
    await vi.waitFor(() => expect(placeCalls).toEqual(['?lang=en', '?lang=en']))
    await vi.waitFor(() => expect(cards()[0]?.textContent).toContain('Cracow'))
    wrapper.unmount()
  })

  it('asks for names after the forecasts, and waits out "too many requests"', async () => {
    const order: string[] = []
    registerEndpoint('/api/forecast', () => {
      order.push('forecast')
      return json(forecastFixture())
    })
    registerEndpoint('/api/places/3099434', () => {
      order.push('name')
      return new Response(JSON.stringify({ error: 'too_many_new_places' }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'retry-after': '1' }
      })
    })
    registerEndpoint('/api/places/2267057', () => {
      order.push('name')
      return json({ ...krakow, name: 'Lisbon' })
    })
    store(PLACES_KEY, [
      { ...GDANSK, latitude: 54.36 },
      { ...LIZBONA, latitude: 38.73 }
    ])
    const wrapper = await open()
    await vi.waitFor(() => expect(order).toContain('name'))
    await new Promise((resolve) => setTimeout(resolve, 100))
    // Two forecasts first (the now card shares the first), then one name;
    // the other waits the second the 429 asked for.
    expect(order).toEqual(['forecast', 'forecast', 'name'])
    expect(cards()[1]!.textContent).toContain('Lizbona')
    await vi.waitFor(() => expect(cards()[1]!.textContent).toContain('Lisbon'), {
      timeout: 3000
    })
    expect(order).toEqual(['forecast', 'forecast', 'name', 'name'])
    wrapper.unmount()
  })

  it('asks no name for a place removed while waiting', async () => {
    const order: string[] = []
    registerEndpoint('/api/places/3099434', () => {
      order.push('gdansk')
      return new Response(JSON.stringify({ error: 'too_many_new_places' }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'retry-after': '1' }
      })
    })
    registerEndpoint('/api/places/2267057', () => {
      order.push('lizbona')
      return json({ ...krakow, name: 'Lisbon' })
    })
    registerEndpoint('/api/forecast', () => json(forecastFixture()))
    store(PLACES_KEY, [GDANSK, LIZBONA])
    const wrapper = await open()
    await vi.waitFor(() => expect(order).toEqual(['gdansk']))
    store(PLACES_KEY, [GDANSK])
    await new Promise((resolve) => setTimeout(resolve, 1300))
    expect(order).toEqual(['gdansk'])
    wrapper.unmount()
  })

  it('follows a change made in another tab', async () => {
    store(PLACES_KEY, [KRAKOW, LIZBONA])
    const wrapper = await open()
    await vi.waitFor(() => expect(cards()).toHaveLength(2))
    store(PLACES_KEY, [LIZBONA])
    await nextTick()
    expect(cards()).toHaveLength(1)
    expect(cards()[0]!.textContent).toContain('Lizbona')
    await vi.waitFor(() => expect(wrapper.get('main section h2').text()).toBe('Now in Lizbona'))
    wrapper.unmount()
  })

  it('shows the place viewed last when none is saved', async () => {
    store(LAST_PLACE_KEY, {
      slug: '@50.06,19.94',
      id: null,
      names: {},
      latitude: 50.06,
      longitude: 19.94
    })
    const wrapper = await open()
    await vi.waitFor(() => expect(nb(wrapper.get('main section').text())).toContain('6.8 °C'))
    expect(wrapper.get('main section h2').text()).toBe('Now in My location')
    expect(wrapper.get('main section').text()).toContain('Viewed last')
    expect(wrapper.get('main section a').attributes('href')).toBe('/en/place/@50.06,19.94')
    wrapper.unmount()
  })

  it('shows a point from the map by its coordinates, not as my location', async () => {
    store(LAST_PLACE_KEY, {
      slug: '@54.9,18.9',
      id: null,
      names: {},
      latitude: 54.9,
      longitude: 18.9,
      own: false
    })
    const wrapper = await open()
    await vi.waitFor(() =>
      expect(nb(wrapper.get('main section h2').text())).toBe('Now in 54.9° N, 18.9° E')
    )
    wrapper.unmount()
  })

  it('invites a search when nothing is saved, and takes the user there', async () => {
    const wrapper = await open()
    await vi.waitFor(() => expect(wrapper.text()).toContain('You have no saved places yet.'))
    expect(wrapper.findAll('main section')).toHaveLength(1)
    await expectNoAxeViolations(document.body)
    const add = wrapper.findAll('main button').find((b) => b.text().includes('Add a place'))!
    await add.trigger('click')
    expect(document.activeElement).toBe(document.querySelector('[role="search"] input'))
    wrapper.unmount()
  })

  it('says it again for a second place of the same name', async () => {
    store(PLACES_KEY, [KRAKOW, { ...LIZBONA, names: { en: 'Kraków' } }])
    const wrapper = await open()
    await vi.waitFor(() => expect(cards()).toHaveLength(2))
    const live = wrapper.findAll('main p[role="status"]').at(-1)!.element
    const said: string[] = []
    new MutationObserver(() => said.push(live.textContent ?? '')).observe(live, {
      childList: true,
      characterData: true,
      subtree: true
    })
    for (const _ of [1, 2]) {
      await wrapper.get('button[aria-label="Remove Kraków from my places"]').trigger('click')
      await vi.waitFor(() => expect(live.textContent).toBe('Removed Kraków from my places.'))
    }
    // Emptied in between, so the second removal is a change to announce.
    expect(said).toEqual(['Removed Kraków from my places.', '', 'Removed Kraków from my places.'])
    wrapper.unmount()
  })

  it('removes a place, says so and keeps the focus on the list', async () => {
    store(PLACES_KEY, [KRAKOW, LIZBONA])
    const wrapper = await open()
    await vi.waitFor(() => expect(cards()).toHaveLength(2))
    const remove = wrapper.get('button[aria-label="Remove Lizbona from my places"]')
    await remove.trigger('click')
    await nextTick()
    expect(cards()).toHaveLength(1)
    expect(usePlacesStore().has(LIZBONA.id)).toBe(false)
    await vi.waitFor(() =>
      expect(wrapper.findAll('main p[role="status"]').map((p) => p.text())).toContain(
        'Removed Lizbona from my places.'
      )
    )
    expect(document.activeElement?.textContent?.trim()).toBe('Your places')
    wrapper.unmount()
  })
})
