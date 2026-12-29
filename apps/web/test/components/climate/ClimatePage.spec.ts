import type { ClimateResponse } from '@weatherhub/shared'
import { mockComponent, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import App from '~/app.vue'
import { LAST_PLACE_KEY } from '~/stores/places'
import { archiveFixture } from '../../climate-archive-fixture'
import { climateFixture } from '../../climate-fixture'
import { forecastFixture, krakow } from '../../forecast-fixture'
import { expectNoAxeViolations } from '../../axe'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

// ECharts needs a canvas, which happy-dom does not have.
mockComponent('ClimateWeekChart', {
  props: ['points'],
  template: '<div data-week :data-count="points.length" />'
})
mockComponent('ClimatePastChart', {
  props: ['bars'],
  template: '<div data-past :data-count="bars.length" />'
})
mockComponent('ClimateYearsChart', {
  props: ['points'],
  template: '<div data-years :data-count="points.length" />'
})

let climate: () => Response
let place: () => Response
let archive: () => Response
/** Ids of the cities whose archive was asked for. */
let archives: string[]

beforeEach(() => {
  registerEndpoint('/api/places/3094802', () => place())
  registerEndpoint('/api/forecast', () => json(forecastFixture()))
  climate = () => json(climateFixture())
  registerEndpoint('/api/climate', () => climate())
  archives = []
  place = () => json(krakow)
  archive = () => json(archiveFixture())
  for (const id of ['3094802', '1'])
    registerEndpoint(`/api/climate/archive/${id}`, () => {
      archives.push(id)
      return archive()
    })
})

afterEach(async () => {
  localStorage.removeItem(LAST_PLACE_KEY)
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

const open = (route: string) => mountSuspended(App, { route, attachTo: document.body })
const text = (wrapper: { text(): string }) => wrapper.text().replaceAll('\u00a0', ' ')

describe('climate page', () => {
  it('shows the week, the last 30 days, the totals and the records against the normal', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await open('/pl/place/3094802-krakow/climate')
    await vi.waitFor(() => expect(wrapper.find('[data-week]').exists()).toBe(true))
    expect(wrapper.get('h1').text()).toBe('Kraków na tle normy')
    await vi.waitFor(() => expect(document.title).toBe('Kraków na tle normy · WeatherHub'))
    expect(text(wrapper)).toContain('Norma z lat 1991–2020 · reanaliza ERA5, oczko ok. 25 km')
    expect(text(wrapper)).toContain('Ostatnie 30 dni były chłodniejsze od normy średnio o 2,6 °C.')
    expect(text(wrapper)).toContain('Wyróżnia się poniedziałek, 21 grudnia: 9,4 °C')
    expect(wrapper.get('[data-week]').attributes('data-count')).toBe('8')
    expect(wrapper.get('[data-past]').attributes('data-count')).toBe('30')
    expect(text(wrapper)).toContain('50,7 mm')
    expect(text(wrapper)).toContain('Śnieg, ostatnie 30 dni')
    expect(text(wrapper)).toContain('Rekordy dla 20 grudnia')
    expect(text(wrapper)).toContain('13,3 °C · 2019')
    expect(wrapper.findAll('nav a[aria-current="page"]').map((a) => a.text())).toEqual(['Klimat'])
    expect(text(wrapper)).toContain('Normy pochodzą z reanalizy ERA5')
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('has the archive since 1940 of a city of the map, and asks for none elsewhere', async () => {
    const city = await open('/en/place/3094802/climate')
    await vi.waitFor(() => expect(city.find('[data-years]').exists()).toBe(true))
    expect(text(city)).toContain('Mean temperature year by year, 1940–2025')
    expect(city.find('[role="alert"]').exists()).toBe(false)
    city.unmount()
    archives = []
    registerEndpoint('/api/places/1', () => json({ ...krakow, id: 1, name: 'Rabka' }))
    const other = await open('/en/place/1/climate')
    await vi.waitFor(() => expect(other.find('[data-week]').exists()).toBe(true))
    expect(other.find('[data-years]').exists()).toBe(false)
    expect(archives).toEqual([])
    other.unmount()
  })

  it('switches the week between highs and lows, and shows it as a table', async () => {
    const wrapper = await open('/en/place/3094802/climate')
    await vi.waitFor(() => expect(wrapper.find('[data-week]').exists()).toBe(true))
    const [high, low] = wrapper.findAll('[role="group"] button')
    expect(high!.attributes('aria-pressed')).toBe('true')
    await low!.trigger('click')
    expect(low!.attributes('aria-pressed')).toBe('true')
    expect(wrapper.get('[role="img"]').attributes('aria-label')).toContain('the low temperature')
    const week = wrapper.findAll('section').find((s) => s.find('[data-week]').exists())!
    const toggle = week.findAll('button').find((b) => b.text() === 'Show as a table')!
    await toggle.trigger('click')
    const rows = week.findAll('table tbody tr')
    expect(rows).toHaveLength(8)
    expect(text(rows[0]!)).toContain('today')
    expect(text(rows[0]!)).toContain('1 °C')
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('marks a NASA POWER stand-in and says the ERA5 normal is on its way', async () => {
    const body: ClimateResponse = {
      ...climateFixture(),
      normals: {
        status: 'ready',
        source: 'power',
        period: { from: 1991, to: 2020 },
        cell: { latitude: 50, longitude: 20 },
        pending: true
      }
    }
    climate = () => json(body)
    const wrapper = await open('/en/place/3094802/climate')
    await vi.waitFor(() => expect(text(wrapper)).toContain('A first normal from NASA POWER'))
    expect(text(wrapper)).toContain('NASA POWER, cell of about 55 × 45 km')
    expect(text(wrapper)).toContain('For now the normal comes from NASA POWER')
    expect(wrapper.find('[data-week]').exists()).toBe(true)
    wrapper.unmount()
  })

  it('says when the normals are prepared, or when they will be available', async () => {
    const days = climateFixture().days.map((day) => ({ ...day, normal: null }))
    climate = () => json({ ...climateFixture(), normals: { status: 'preparing' }, days })
    const preparing = await open('/en/place/3094802/climate')
    await vi.waitFor(() => expect(text(preparing)).toContain('Preparing the normal for this place'))
    expect(preparing.find('[data-week]').exists()).toBe(false)
    preparing.unmount()

    climate = () =>
      json({
        ...climateFixture(),
        normals: { status: 'unavailable', retryAt: '2026-12-20T13:05:00.000Z' },
        days
      })
    const limited = await open('/en/place/3094802/climate')
    await vi.waitFor(() => expect(text(limited)).toContain('The normal will be available after'))
    await expectNoAxeViolations(document.body)
    limited.unmount()
  })

  it('shows the last 30 days as a table too', async () => {
    const wrapper = await open('/en/place/3094802/climate')
    await vi.waitFor(() => expect(wrapper.find('[data-past]').exists()).toBe(true))
    const past = wrapper.findAll('section').find((s) => s.find('[data-past]').exists())!
    await past
      .findAll('button')
      .find((b) => b.text() === 'Show as a table')!
      .trigger('click')
    const rows = past.findAll('table tbody tr')
    expect(rows).toHaveLength(30)
    expect(text(past.get('caption'))).toBe(
      'Daily mean temperature against the normal, last 30 days'
    )
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('offers a retry when the climate fails', async () => {
    climate = () => json({ error: 'source_unavailable' }, 503)
    const wrapper = await open('/en/place/3094802/climate')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toContain('The climate data could not be loaded')
    )
    climate = () => json(climateFixture())
    await wrapper.get('[role="alert"] button').trigger('click')
    // The button is gone with the message; focus must not go with it.
    expect(document.activeElement?.id).toBe('main')
    await vi.waitFor(() => expect(wrapper.find('[data-week]').exists()).toBe(true))
    wrapper.unmount()
  })

  it('offers a retry when only the archive fails', async () => {
    archive = () => json({ error: 'source_unavailable' }, 503)
    const wrapper = await open('/en/place/3094802/climate')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toContain('The climate archive could not be')
    )
    await vi.waitFor(() => expect(wrapper.find('[data-week]').exists()).toBe(true))
    archive = () => json(archiveFixture())
    await wrapper.get('[role="alert"] button').trigger('click')
    // Focus stays at the archive: the page above it has not changed.
    const focused = document.activeElement
    expect(focused?.id).toBe('')
    expect(focused?.tagName).toBe('DIV')
    await vi.waitFor(() => expect(focused?.querySelector('[data-years]')).toBeTruthy())
    expect(document.activeElement).toBe(focused)
    wrapper.unmount()
  })

  it('needs nothing of the place for a city of the map', async () => {
    place = () => json({ error: 'source_unavailable' }, 503)
    const wrapper = await open('/en/place/3094802/climate')
    await vi.waitFor(() => expect(wrapper.find('[data-week]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.find('[data-years]').exists()).toBe(true))
    expect(wrapper.get('h1').text()).toBe('Krakow against the normal')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('has the climate of the place viewed last when the place cannot be loaded', async () => {
    registerEndpoint('/api/places/3080866', () => json({ error: 'source_unavailable' }, 503))
    const names = { en: 'Zakopane' }
    const last = { slug: '3080866', id: 3080866, names, latitude: 49.3, longitude: 19.95 }
    const newValue = JSON.stringify(last)
    localStorage.setItem(LAST_PLACE_KEY, newValue)
    window.dispatchEvent(new StorageEvent('storage', { key: LAST_PLACE_KEY, newValue }))
    const wrapper = await open('/en/place/3080866/climate')
    await vi.waitFor(() => expect(wrapper.find('[data-week]').exists()).toBe(true))
    await vi.waitFor(() => expect(wrapper.get('h1').text()).toBe('Climate'))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
    localStorage.removeItem(LAST_PLACE_KEY)
    window.dispatchEvent(new StorageEvent('storage', { key: LAST_PLACE_KEY, newValue: null }))
  })

  it('says so when nobody knows where the place is', async () => {
    registerEndpoint('/api/places/3080866', () => json({ error: 'source_unavailable' }, 503))
    const wrapper = await open('/en/place/3080866/climate')
    await vi.waitFor(() =>
      expect(wrapper.get('[role="alert"]').text()).toContain('The climate data could not be loaded')
    )
    expect(wrapper.find('[data-week]').exists()).toBe(false)
    expect(wrapper.get('h1').text()).toBe('Climate')
    // Nothing seems to be on its way.
    expect(wrapper.get('main p[role="status"]').text()).toBe('')
    wrapper.unmount()
  })

  it('says a place that does not exist is not found', async () => {
    const wrapper = await open('/en/place/nowhere/climate')
    await vi.waitFor(() => expect(wrapper.get('h1').text()).not.toBe(''))
    expect(wrapper.find('[data-week]').exists()).toBe(false)
    wrapper.unmount()
  })
})

describe('climate page without a place', () => {
  /** Sets a stored value as another tab would, so the store picks it up. */
  function store(value: unknown) {
    const raw = value === null ? null : JSON.stringify(value)
    if (raw === null) localStorage.removeItem(LAST_PLACE_KEY)
    else localStorage.setItem(LAST_PLACE_KEY, raw)
    window.dispatchEvent(new StorageEvent('storage', { key: LAST_PLACE_KEY, newValue: raw }))
  }

  it('offers the search, and the place viewed last', async () => {
    store(null)
    const empty = await open('/en/climate')
    expect(empty.get('h1').text()).toBe('Climate')
    expect(empty.find('input[role="combobox"]').exists()).toBe(true)
    expect(empty.text()).not.toContain('Last viewed')
    await expectNoAxeViolations(document.body)

    store({
      slug: '3094802-krakow',
      id: 3094802,
      names: { en: 'Kraków' },
      latitude: 50.06,
      longitude: 19.94
    })
    await vi.waitFor(() => expect(empty.text()).toContain('Last viewed: Kraków'))
    const link = empty.findAll('main a').find((a) => a.text() === 'Last viewed: Kraków')!
    expect(link.attributes('href')).toBe('/en/place/3094802-krakow/climate')
    expect(empty.get('nav a[href="/en/place/3094802-krakow/climate"]').text()).toBe('Climate')

    // A position has a climate too, and no name.
    store({ slug: '@50.06,19.94', id: null, names: {}, latitude: 50.06, longitude: 19.94 })
    await vi.waitFor(() => expect(empty.text()).toContain('Last viewed: My location'))
    expect(empty.find('main a[href="/en/place/@50.06,19.94/climate"]').exists()).toBe(true)
    store(null)
    empty.unmount()
  })
})
