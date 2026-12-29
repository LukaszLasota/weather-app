import { mockComponent, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { MAX_SAVED_PLACES } from '@weatherhub/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import App from '~/app.vue'
import { clearKnownCounties } from '~/composables/usePlaceWarnings'
import { LAST_PLACE_KEY, PLACES_KEY, usePlacesStore } from '~/stores/places'
import { airFixture } from '../../air-fixture'
import { climateFixture } from '../../climate-fixture'
import { forecastFixture, krakow, zakopane } from '../../forecast-fixture'
import { PLANNER_NOW, plannerAir, plannerForecast } from '../../planner-fixture'
import { gaugeFixture, nearestGaugeFixture } from '../../rivers-fixture'
import { KRAKOW_COUNTY, riseFixture, warningFixture, warningsFixture } from '../../warnings-fixture'
import { expectNoAxeViolations } from '../../axe'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers }
  })

// ECharts needs a canvas, which happy-dom does not have.
mockComponent('HourlyChart', {
  props: ['utcOffsetSeconds'],
  template: '<div data-chart :data-offset="utcOffsetSeconds" />'
})

let place: () => Response
let forecast: () => Response
let nearest: () => Response
let climate: () => Response
let warnings: () => Response
let river: () => Response
let air: () => Response
let countyCalls: string[]

beforeEach(() => {
  place = () => json(krakow)
  forecast = () => json(forecastFixture())
  registerEndpoint('/api/places/3094802', () => place())
  registerEndpoint('/api/forecast', () => forecast())
  nearest = () => json({ statusCode: 404, error: 'place_not_found', message: 'No place' }, 404)
  registerEndpoint('/api/places/nearest', () => nearest())
  climate = () => json(climateFixture())
  registerEndpoint('/api/climate', () => climate())
  clearKnownCounties()
  warnings = () => json(warningsFixture([], { now: Date.now() }))
  registerEndpoint('/api/warnings', () => warnings())
  river = vi.fn(() => json(nearestGaugeFixture(gaugeFixture({}, Date.now()), { now: Date.now() })))
  registerEndpoint('/api/rivers/nearest', () => river())
  air = () => json(airFixture({}, Date.now()))
  registerEndpoint('/api/air', () => air())
  countyCalls = []
  registerEndpoint('/api/counties', (event: { path: string }) => {
    countyCalls.push(decodeURIComponent(new URL(event.path, 'http://x').search))
    return json({ counties: [KRAKOW_COUNTY] })
  })
})

/** Sets a stored value as another tab would, so the store picks it up. */
function store(key: string, value: unknown) {
  const raw = value === null ? null : JSON.stringify(value)
  if (raw === null) localStorage.removeItem(key)
  else localStorage.setItem(key, raw)
  window.dispatchEvent(new StorageEvent('storage', { key, newValue: raw }))
}

afterEach(async () => {
  store(PLACES_KEY, null)
  store(LAST_PLACE_KEY, null)
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

async function open(route: string) {
  return mountSuspended(App, { route, attachTo: document.body })
}

describe('place page', () => {
  it('shows the place and its forecast, with the name as title and heading', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await open('/pl/place/3094802-krakow')
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    expect(wrapper.get('h1').text()).toBe('Kraków')
    expect(wrapper.get('main').text().replaceAll('\u00a0', ' ')).toContain(
      'Małopolskie, Polska · 50,06° N, 19,94° E'
    )
    await vi.waitFor(() => expect(document.title).toBe('Kraków · WeatherHub'))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(wrapper.get('main').text()).toContain('Najbliższe 48 godzin')
    expect(wrapper.get('[data-chart]').attributes('data-offset')).toBe('3600')
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('shows today against the normal, with a link to the climate page', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await open('/pl/place/3094802-krakow')
    await vi.waitFor(() => expect(wrapper.text()).toContain('Dziś maksymalnie'))
    const text = () => wrapper.text().replaceAll('\u00a0', ' ')
    expect(text()).toContain('Cieplej niż zwykle.')
    expect(text()).toContain('Zwykle 2,7 °C; w 9 na 10 lat od -3,4 °C do 8,7 °C.')
    expect(
      wrapper.findAll('li > .sr-only').filter((label) => label.text().includes('maksimum'))
    ).toHaveLength(8)
    expect(wrapper.get('a[href$="/climate"]').attributes('href')).toBe(
      '/pl/place/3094802-krakow/climate'
    )
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('keeps the forecast when the climate fails, and offers a retry for it', async () => {
    climate = () => json({ error: 'source_unavailable' }, 503)
    const wrapper = await open('/en/place/3094802')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toContain('The climate data could not be loaded')
    )
    expect(wrapper.findAll('[data-bar]')).toHaveLength(16)
    climate = () => json(climateFixture())
    await wrapper.get('[role="alert"] button').trigger('click')
    await vi.waitFor(() => expect(wrapper.text()).toContain("Today's high"))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows the warnings for the county of the place, above the forecast', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    warnings = () => json(warningsFixture([warningFixture({}, Date.now())], { now: Date.now() }))
    const wrapper = await open('/pl/place/3094802-krakow')
    await vi.waitFor(() =>
      expect(wrapper.get('main summary').text()).toContain('Ostrzeżenie 2. stopnia: Silny wiatr')
    )
    expect(countyCalls).toEqual(['?lat=50.06143&lon=19.93658'])
    const headings = wrapper.findAll('main h1, main h2').map((h) => h.text())
    expect(headings.slice(0, 3)).toEqual(['Kraków', 'Ostrzeżenia meteorologiczne', 'Teraz'])
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('keeps the warnings when the forecast fails, and says when they cannot be checked', async () => {
    forecast = () => json({ error: 'source_unavailable' }, 503)
    warnings = () => json(warningsFixture([warningFixture({}, Date.now())], { now: Date.now() }))
    const wrapper = await open('/en/place/3094802')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.find('main summary').exists()).toBe(true))
    wrapper.unmount()

    forecast = () => json(forecastFixture())
    warnings = () => json({ error: 'source_unavailable' }, 503)
    const other = await open('/en/place/3094802')
    await vi.waitFor(() =>
      expect(other.get('main').text()).toContain('The weather warnings could not be checked.')
    )
    expect(other.get('main').text()).not.toContain('No weather warnings')
    other.unmount()
  })

  it('holds the room for the cards of Poland on the Polish page until the place is known', async () => {
    let answer!: (response: Response) => void
    const later = new Promise<Response>((resolve) => (answer = resolve))
    registerEndpoint('/api/places/3080866', () => later)
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await open('/pl/place/3080866-zakopane')
    const headings = () => wrapper.findAll('main h2').map((h) => h.text())
    const polish = ['Ostrzeżenia meteorologiczne', 'Stan wody w pobliżu']
    expect(headings()).toEqual(expect.arrayContaining([...polish, 'Jakość powietrza']))
    expect(wrapper.text()).not.toContain('Brak ostrzeżeń')
    expect(countyCalls).toEqual([])
    expect(river).not.toHaveBeenCalled()
    answer(json({ ...zakopane, name: 'Lizbona', latitude: 38.72, longitude: -9.13 }))
    await vi.waitFor(() => expect(wrapper.get('h1').text()).toBe('Lizbona'))
    for (const heading of polish) expect(headings()).not.toContain(heading)
    expect(headings()).toContain('Jakość powietrza')
    wrapper.unmount()
  })

  it('holds only the room of what every place has on the English page', async () => {
    let answer!: (response: Response) => void
    const later = new Promise<Response>((resolve) => (answer = resolve))
    registerEndpoint('/api/places/3080866', () => later)
    const wrapper = await open('/en/place/3080866-zakopane')
    const headings = () => wrapper.findAll('main h2').map((h) => h.text())
    expect(headings()).toContain('Air quality')
    expect(headings()).not.toContain('Water level nearby')
    answer(json(zakopane))
    await vi.waitFor(() => expect(headings()).toContain('Water level nearby'))
    wrapper.unmount()
  })

  it('waits for nothing of a city of the map, and asks for each thing once', async () => {
    let answer!: (response: Response) => void
    const later = new Promise<Response>((resolve) => (answer = resolve))
    registerEndpoint('/api/places/3094802', () => later)
    const asked = { climate: vi.fn(climate), air: vi.fn(air), warnings: vi.fn(warnings) }
    ;({ climate, air, warnings } = asked)
    const wrapper = await open('/en/place/3094802-krakow')
    const main = wrapper.get('main')
    expect(wrapper.findAll('main h2').map((h) => h.text())).toEqual(
      expect.arrayContaining(['Weather warnings', 'Water level nearby', 'Air quality'])
    )
    await vi.waitFor(() =>
      expect(main.text()).toContain('No weather warnings from IMGW (city of Kraków).')
    )
    await vi.waitFor(() => expect(main.text()).toContain('Wisłoka'))
    answer(json(krakow))
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    for (const ask of [...Object.values(asked), river]) expect(ask).toHaveBeenCalledOnce()
    expect(countyCalls).toHaveLength(1)
    wrapper.unmount()
  })

  it('asks about a position at once, without waiting for its name', async () => {
    nearest = () => new Response(null, { status: 500 })
    let answer!: (response: Response) => void
    const later = new Promise<Response>((resolve) => (answer = resolve))
    registerEndpoint('/api/places/nearest', () => later)
    const wrapper = await open('/en/place/@50.06,19.94')
    await vi.waitFor(() => expect(countyCalls).toEqual(['?lat=50.06&lon=19.94']))
    answer(nearest())
    await vi.waitFor(() =>
      expect(wrapper.get('main').text()).toContain(
        'No weather warnings from IMGW (city of Kraków).'
      )
    )
    expect(countyCalls).toHaveLength(1)
    wrapper.unmount()
  })

  const KNOWN = { id: 3080866, names: { en: 'Kraków' }, latitude: 50.06143, longitude: 19.93658 }
  it.each([
    ['saved', PLACES_KEY, [{ ...KNOWN, admin1: null, country: null }]],
    ['last viewed', LAST_PLACE_KEY, { ...KNOWN, slug: '3080866-zakopane' }]
  ])('keeps the warnings of a %s place that cannot be loaded', async (_, key, value) => {
    store(key, value)
    registerEndpoint('/api/places/3080866', () => json({ error: 'source_unavailable' }, 503))
    warnings = () => json(warningsFixture([warningFixture({}, Date.now())], { now: Date.now() }))
    const wrapper = await open('/en/place/3080866')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    await vi.waitFor(() =>
      expect(wrapper.get('main summary').text()).toContain('Level 2 warning: Strong wind')
    )
    wrapper.unmount()
  })

  it('shows the nearest river gauge, with the river warnings of the voivodeship', async () => {
    const now = Date.now()
    warnings = () => json(warningsFixture([], { now, rivers: [riseFixture({}, now)] }))
    const wrapper = await open('/en/place/3094802')
    const card = () => wrapper.findAll('section').find((s) => s.text().includes('Wisłoka'))
    await vi.waitFor(() => expect(card()?.text().replaceAll('\u00a0', ' ')).toContain('232 cm'))
    await vi.waitFor(() =>
      expect(card()!.get('summary').text()).toContain('Rapidly rising water levels')
    )
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('keeps the air and the river with its warnings when the forecast fails', async () => {
    const now = Date.now()
    forecast = () => json({ error: 'source_unavailable' }, 503)
    warnings = () => json(warningsFixture([], { now, rivers: [riseFixture({}, now)] }))
    const wrapper = await open('/en/place/3094802')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    const card = () => wrapper.findAll('section').find((s) => s.text().includes('Wisłoka'))
    await vi.waitFor(() =>
      expect(card()!.get('summary').text()).toContain('Rapidly rising water levels')
    )
    await vi.waitFor(() => expect(wrapper.get('main').text()).toContain('Mielec, ul. Biernackiego'))
    // Nothing of the forecast is left waiting beside them.
    expect(wrapper.find('main .animate-pulse, main [aria-busy="true"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('shows the air quality, of the model and of the station near', async () => {
    const wrapper = await open('/en/place/3094802')
    const card = () => wrapper.findAll('section').find((s) => s.text().includes('Air quality'))
    await vi.waitFor(() => expect(card()?.text()).toContain('European index: 35'))
    expect(card()!.text()).toContain('Mielec, ul. Biernackiego')
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('leads to the planner from the best hours of today, then of tomorrow', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: PLANNER_NOW })
    try {
      await useNuxtApp().$i18n.setLocale('pl')
      forecast = () => json(plannerForecast())
      air = () => json(plannerAir())
      const wrapper = await open('/pl/place/3094802-krakow')
      // The menu has a link there too.
      const card = () => {
        const links = wrapper.findAll('main a[href="/pl/place/3094802-krakow/planner"]')
        expect(links).toHaveLength(1)
        expect(links[0]!.text()).toContain('Otwórz planer')
        return wrapper
          .findAll('main section')
          .find((section) => section.element.contains(links[0]!.element))!
      }
      await vi.waitFor(() => expect(card().get('h2').text()).toBe('Kiedy dziś najlepiej?'))
      const lines = () =>
        card()
          .findAll('li')
          .map((line) => line.text())
      expect(lines()).toEqual([
        'Bieganie17:00–20:00',
        'Rowermoże być 15:00–23:00',
        'Spacer17:00–19:00',
        'Pranie na dworzemoże być 15:00–20:00',
        'Grillmoże być 17:00–22:00'
      ])
      await expectNoAxeViolations(document.body)
      vi.setSystemTime('2027-04-13T16:00:00Z')
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.waitFor(() => expect(card().get('h2').text()).toBe('Kiedy jutro najlepiej?'))
      expect(lines()[0]).toBe('Bieganie9:00–15:00')
      wrapper.unmount()
    } finally {
      vi.useRealTimers()
    }
  })

  it('keeps the rest of the page when the air quality fails', async () => {
    air = () => json({ error: 'source_unavailable' }, 503)
    const wrapper = await open('/en/place/3094802')
    await vi.waitFor(() =>
      expect(wrapper.get('main').text()).toContain('The air quality could not be loaded.')
    )
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('has no warnings section, and asks for none, outside Poland', async () => {
    const lisbon = { ...zakopane, name: 'Lisbon', latitude: 38.72, longitude: -9.13 }
    registerEndpoint('/api/places/3080866', () => json(lisbon))
    const wrapper = await open('/en/place/3080866')
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    expect(wrapper.get('main').text()).not.toMatch(/warning|water level/i)
    expect(countyCalls).toEqual([])
    expect(river).not.toHaveBeenCalled()
    wrapper.unmount()
  })

  it('says the place is not found and offers the search', async () => {
    const wrapper = await open('/en/place/not-a-place')
    await vi.waitFor(() => expect(wrapper.get('h1').text()).toBe('Place not found'))
    // Announced: the live region outlives the swap of the page's content.
    expect(wrapper.get('main p.sr-only[role="status"]').text()).toBe('Place not found')
    expect(wrapper.find('[role="search"] input').exists()).toBe(true)
    expect(wrapper.get('main a[href="/en"]').text()).toBe('Back to home')
    await vi.waitFor(() => expect(document.title).toBe('Place not found · WeatherHub'))
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('offers a retry when the source fails, and loads on retry', async () => {
    forecast = () => json({ error: 'source_unavailable' }, 503)
    const wrapper = await open('/en/place/3094802')
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('[role="alert"]').text()).toContain(
      'The data source is not responding right now.'
    )
    expect(wrapper.get('h1').text()).toBe('Kraków')
    await expectNoAxeViolations(document.body)

    forecast = () => json(forecastFixture())
    await wrapper.get('[role="alert"] button').trigger('click')
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('gives the wait when there are too many requests', async () => {
    place = () => json({ error: 'too_many_new_places' }, 429, { 'retry-after': '30' })
    const wrapper = await open('/en/place/3094802')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toContain(
        'Too many requests at once. Try again in 30 s.'
      )
    )
    // No name to show: a plain heading, no placeholders left pulsing.
    expect(wrapper.get('h1').text()).toBe('Forecast')
    expect(wrapper.find('.animate-pulse').exists()).toBe(false)
    wrapper.unmount()
  })

  it('adds the place to my places and takes it off again', async () => {
    const wrapper = await open('/en/place/3094802-krakow')
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    const button = () => wrapper.findAll('button').find((b) => /my places/i.test(b.text()))!
    const said = () => wrapper.findAll('main p[role="status"]').map((p) => p.text())
    expect(button().text()).toBe('Add to my places')
    await button().trigger('click')
    expect(usePlacesStore().places).toEqual([
      {
        id: 3094802,
        names: { en: 'Kraków' },
        admin1: 'Małopolskie',
        country: 'Polska',
        latitude: 50.06143,
        longitude: 19.93658
      }
    ])
    expect(button().text()).toBe('In my places')
    await vi.waitFor(() => expect(said()).toContain('Added Kraków to my places.'))
    await button().trigger('click')
    expect(usePlacesStore().has(3094802)).toBe(false)
    await vi.waitFor(() => expect(said()).toContain('Removed Kraków from my places.'))
    // The page also became the place viewed last: the "Forecast" link.
    const nav = wrapper.get('nav a[href="/en/place/3094802-krakow"]')
    expect(nav.text()).toBe('Forecast')
    expect(nav.attributes('aria-current')).toBe('page')
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('saves the names already learnt for the place', async () => {
    store(LAST_PLACE_KEY, {
      slug: '3094802-krakow',
      id: 3094802,
      names: { pl: 'Kraków' },
      latitude: 50.06143,
      longitude: 19.93658
    })
    const wrapper = await open('/en/place/3094802-krakow')
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Add to my places')!
      .trigger('click')
    expect(usePlacesStore().places[0]!.names).toEqual({ pl: 'Kraków', en: 'Kraków' })
    wrapper.unmount()
  })

  it('says so when my places are full', async () => {
    store(
      PLACES_KEY,
      Array.from({ length: MAX_SAVED_PLACES }, (_, i) => ({
        id: i + 1,
        names: { en: `Place ${i + 1}` },
        admin1: null,
        country: null,
        latitude: 0,
        longitude: 0
      }))
    )
    const wrapper = await open('/en/place/3094802-krakow')
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    await wrapper
      .findAll('button')
      .find((b) => b.text() === 'Add to my places')!
      .trigger('click')
    const full = () =>
      wrapper.findAll('main p[role="status"]').find((p) => /20 places/.test(p.text()))
    await vi.waitFor(() => expect(full()).toBeTruthy())
    const message = full()
    expect(message?.text()).toBe(
      'You already have 20 places. Remove one on the start page to add a new one.'
    )
    expect(message?.classes()).not.toContain('sr-only')
    expect(usePlacesStore().has(3094802)).toBe(false)
    wrapper.unmount()
  })

  it('offers no saving for a position with no place near', async () => {
    const wrapper = await open('/en/place/@50.06,19.94')
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    expect(wrapper.findAll('button').some((b) => /my places/i.test(b.text()))).toBe(false)
    wrapper.unmount()
  })

  it('saves the place a position is named after, where that place is', async () => {
    nearest = () => json(krakow)
    const wrapper = await open('/en/place/@50.07,19.95')
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    const button = () => wrapper.findAll('button').find((b) => /my places/i.test(b.text()))
    expect(button()?.text()).toBe('Add to my places')
    await button()!.trigger('click')
    expect(usePlacesStore().places).toEqual([
      {
        id: 3094802,
        names: { en: 'Kraków' },
        admin1: 'Małopolskie',
        country: 'Polska',
        latitude: 50.06143,
        longitude: 19.93658
      }
    ])
    expect(button()!.text()).toBe('In my places')
    await vi.waitFor(() => expect(wrapper.text()).toContain('Added Kraków to my places.'))
    await expectNoAxeViolations(document.body)
    await button()!.trigger('click')
    expect(usePlacesStore().places).toEqual([])
    wrapper.unmount()
  })

  it('holds the room of the button until it is known whether a place is near', async () => {
    let answer!: (response: Response) => void
    const later = vi.fn(() => new Promise<Response>((resolve) => (answer = resolve)))
    registerEndpoint('/api/places/nearest', () => later())
    const wrapper = await open('/en/place/@50.07,19.95')
    const room = () => wrapper.find('[data-save-room]').exists()
    const offered = () => wrapper.findAll('button').some((b) => /my places/i.test(b.text()))
    // Also when the page has stopped waiting for the name.
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16), 5_000)
    expect([room(), offered()]).toEqual([true, false])
    answer(json(krakow))
    await vi.waitFor(() => expect([room(), offered()]).toEqual([false, true]))

    await useNuxtApp().$router.push('/en/place/@54.9,18.9')
    await vi.waitFor(() => expect(later).toHaveBeenCalledTimes(2))
    await vi.waitFor(() => expect([room(), offered()]).toEqual([true, false]))
    answer(json({ error: 'place_not_found' }, 404))
    await vi.waitFor(() => expect(room()).toBe(false))
    expect(offered()).toBe(false)
    wrapper.unmount()
  })

  it('shows a position by its coordinates when no place is near', async () => {
    const wrapper = await open('/en/place/@50.06,19.94')
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    const coordinates = '50.06°\u00a0N, 19.94°\u00a0E'
    expect(wrapper.get('h1').text()).toBe(coordinates)
    // Not again under the heading.
    expect(wrapper.get('h1').element.nextElementSibling).toBeNull()
    wrapper.unmount()
  })

  it('names a position after the nearest place, with its region and own point', async () => {
    nearest = () => json(krakow)
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await open('/pl/place/@50.07,19.95')
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    expect(wrapper.get('h1').text()).toBe('Kraków')
    expect(wrapper.get('main').text().replaceAll('\u00a0', ' ')).toContain(
      'Małopolskie, Polska · 50,07° N, 19,95° E'
    )
    await vi.waitFor(() => expect(document.title).toBe('Kraków · WeatherHub'))
    wrapper.unmount()
  })
})
