import { mockComponent, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp } from '#imports'
import App from '~/app.vue'
import { forecastFixture, krakow } from '../../forecast-fixture'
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

beforeEach(() => {
  place = () => json(krakow)
  forecast = () => json(forecastFixture())
  registerEndpoint('/api/places/3094802', () => place())
  registerEndpoint('/api/forecast', () => forecast())
})

afterEach(async () => {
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

  it('names a position "my location"', async () => {
    const wrapper = await open('/en/place/@50.06,19.94')
    await vi.waitFor(() => expect(wrapper.findAll('[data-bar]')).toHaveLength(16))
    expect(wrapper.get('h1').text()).toBe('My location')
    wrapper.unmount()
  })
})
