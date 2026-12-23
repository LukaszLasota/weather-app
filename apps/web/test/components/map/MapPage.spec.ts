import { mockComponent, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp, useRouter } from '#imports'
import App from '~/app.vue'
import { usePlacesStore } from '~/stores/places'
import { forecastFixture, krakow as KRAKOW } from '../../forecast-fixture'
import { mapFixture } from '../../map-fixture'
import { expectNoAxeViolations } from '../../axe'

const HOUR_MS = 3_600_000
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

// The map itself has its own test, with a stand-in for MapLibre.
mockComponent('WeatherMap', {
  props: ['cities', 'time', 'chosen'],
  emits: ['select', 'pick', 'unsupported'],
  template: `<div data-map :data-cities="cities.length" :data-time="time" :data-chosen="JSON.stringify(chosen)">
    <canvas tabindex="0" @click="$emit('pick', 54.9012, 18.8967)" />
    <button data-select @click="$emit('select', 3094802)">Kraków</button>
    <button data-unsupported @click="$emit('unsupported')">x</button>
  </div>`
})

let answer: () => Response
let forecast: () => Response
let nearest: () => Response
/** The API's requests for the chosen place, as path and query. */
let asked: string[]
const start = () => Math.floor(Date.now() / HOUR_MS) * HOUR_MS

beforeEach(() => {
  answer = () => json(mapFixture(undefined, start()))
  registerEndpoint('/api/map/cities', () => answer())
  asked = []
  forecast = () => json(forecastFixture())
  nearest = () => json({ error: 'place_not_found', message: 'x' }, 404)
  const noted = (reply: () => Response) => (event: { path?: string; url?: URL }) => {
    asked.push(decodeURIComponent(String(event.path ?? event.url)).replace(/^.*\/api/, ''))
    return reply()
  }
  registerEndpoint(
    '/api/forecast',
    noted(() => forecast())
  )
  registerEndpoint(
    '/api/places/nearest',
    noted(() => nearest())
  )
  registerEndpoint(
    '/api/places/3094802',
    noted(() => json(KRAKOW))
  )
})
afterEach(async () => {
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

async function open(route: string) {
  await useNuxtApp().$i18n.setLocale(route.startsWith('/pl') ? 'pl' : 'en')
  return mountSuspended(App, { route, attachTo: document.body })
}
type Page = Awaited<ReturnType<typeof open>>
const loaded = (page: Page) => vi.waitFor(() => expect(page.find('table').exists()).toBe(true))
/** The chosen place's weather. */
const panel = (page: Page) => page.find('section:has(h2[tabindex="-1"])')
const text = (part: { text: () => string }) => part.text().replaceAll('\u00a0', ' ')
const krakow = (page: Page) =>
  page
    .findAll('tbody tr')
    .find((row) => row.text().startsWith('Krak'))!
    .text()
    .replaceAll('\u00a0', ' ')

describe('map page', () => {
  it('shows the cities now on the map and in the table, and links from the header', async () => {
    const page = await open('/pl/map')
    expect(page.get('h1').text()).toBe('Mapa pogody')
    await loaded(page)
    await vi.waitFor(() => expect(document.title).toBe('Mapa pogody · WeatherHub'))
    await vi.waitFor(() => expect(page.find('[data-map]').exists()).toBe(true))
    expect(page.get('[data-map]').attributes('data-cities')).toBe('3')
    expect(page.get('input[type="range"]').attributes('max')).toBe('47')
    expect(krakow(page)).toBe('Kraków2,4 °C0 mm')
    expect(page.get('header nav a[href="/pl/map"]').text()).toBe('Mapa')
    await expectNoAxeViolations(document.body)
    page.unmount()
  })

  it('moves the map and the table with the slider, and keeps the hour in the address', async () => {
    const page = await open('/en/map')
    await loaded(page)
    await page.get('input[type="range"]').setValue('10')
    expect(krakow(page)).toBe('Kraków7.4 °C0.2 mm')
    const router = useRouter()
    await vi.waitFor(() => expect(router.currentRoute.value.query).toEqual({ h: '10' }))
    await page.get('input[type="range"]').setValue('0')
    await vi.waitFor(() => expect(router.currentRoute.value.query).toEqual({}))
    page.unmount()
  })

  it('goes back to now when a link clears the hour from the address', async () => {
    const page = await open('/en/map?h=5')
    await loaded(page)
    // What a click on "Map" does (links here do not navigate).
    await useRouter().push('/en/map')
    const slider = page.get<HTMLInputElement>('input[type="range"]').element
    await vi.waitFor(() => expect(slider.value).toBe('0'))
    page.unmount()
  })

  it('follows the address back and forth, also right after it changed', async () => {
    const page = await open('/en/map')
    await loaded(page)
    const router = useRouter()
    const slider = page.get<HTMLInputElement>('input[type="range"]')
    await slider.setValue('5')
    await vi.waitFor(() => expect(router.currentRoute.value.query).toEqual({ h: '5' }))
    await router.push('/en/map')
    await vi.waitFor(() => expect(slider.element.value).toBe('0'))
    await router.push('/en/map?h=5')
    await vi.waitFor(() => expect(slider.element.value).toBe('5'))
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(slider.element.value).toBe('5')
    expect(router.currentRoute.value.query).toEqual({ h: '5' })
    page.unmount()
  })

  it.each([
    ['after the slider moved', { hour: '5', play: false, wait: 500 }],
    ['when playing would end meanwhile', { hour: '46', play: true, wait: 1300 }]
  ])('does not call off leaving %s', async (_, { hour, play, wait }) => {
    const page = await open('/en/map')
    await loaded(page)
    const router = useRouter()
    // The next page's code takes longer to come than the slider's 300 ms,
    // and than playing its last hour.
    const slow = router.beforeResolve(() => new Promise((resolve) => setTimeout(resolve, wait)))
    await page.get('input[type="range"]').setValue(hour)
    if (play) await page.get('button[aria-label="Play the next hours"]').trigger('click')
    await router.push('/en/sources')
    slow()
    expect(router.currentRoute.value.path).toBe('/en/sources')
    page.unmount()
  })

  it.each([
    ['5', '5'],
    ['99', '47'],
    ['abc', '0']
  ])('opens at the hour of the address: h=%s is %s', async (query, hour) => {
    const page = await open(`/en/map?h=${query}`)
    await loaded(page)
    expect(page.get<HTMLInputElement>('input[type="range"]').element.value).toBe(hour)
    page.unmount()
  })

  it('plays the hours until the slider is moved by hand', async () => {
    const page = await open('/en/map')
    await loaded(page)
    await page.get('button[aria-label="Play the next hours"]').trigger('click')
    const slider = page.get<HTMLInputElement>('input[type="range"]')
    await vi.waitFor(() => expect(Number(slider.element.value)).toBeGreaterThan(0), 3000)
    await slider.setValue('30')
    expect(page.find('button[aria-label="Play the next hours"]').exists()).toBe(true)
    page.unmount()
  })

  it('shows the weather now in a city chosen on the map, and closes with Escape', async () => {
    const page = await open('/en/map?h=5')
    await loaded(page)
    await vi.waitFor(() => expect(page.find('[data-map]').exists()).toBe(true))
    expect(panel(page).exists()).toBe(false)
    expect(asked).toEqual([])
    const marker = page.get<HTMLElement>('[data-select]')
    marker.element.focus()
    await marker.trigger('click')
    await vi.waitFor(() => expect(document.activeElement?.tagName).toBe('H2'))
    await vi.waitFor(() => expect(text(panel(page))).toContain('6.8 °C'))
    expect(panel(page).get('h2').text()).toBe('Kraków')
    expect(text(panel(page))).toContain('wind 24 km/h from the west')
    expect(text(panel(page).get('[role="status"]'))).toBe(
      'Kraków, now: 6.8 °C, Partly cloudy, wind 24 km/h from the west.'
    )
    expect(panel(page).get('a').attributes('href')).toBe('/en/place/3094802-krakow')
    expect(page.get('[data-map]').attributes('data-chosen')).toBe('{"kind":"id","id":3094802}')
    const { currentRoute } = useRouter()
    await vi.waitFor(() => expect(currentRoute.value.query).toEqual({ h: '5', at: '3094802' }))
    // The start page goes on showing the place whose page was open last.
    expect(usePlacesStore().lastPlace).toBeNull()
    await expectNoAxeViolations(document.body)

    await panel(page).get('h2').trigger('keydown', { key: 'Escape' })
    expect(panel(page).exists()).toBe(false)
    expect(document.activeElement).toBe(marker.element)
    await vi.waitFor(() => expect(currentRoute.value.query).toEqual({ h: '5' }))
    page.unmount()
  })

  it('closes the panel with Escape on the map, without moving focus', async () => {
    const page = await open('/en/map?at=3094802')
    await loaded(page)
    await vi.waitFor(() => expect(page.find('[data-map]').exists()).toBe(true))
    const marker = page.get<HTMLElement>('[data-select]')
    marker.element.focus()
    await marker.trigger('keydown', { key: 'Escape' })
    expect(panel(page).exists()).toBe(false)
    expect(document.activeElement).toBe(marker.element)
    page.unmount()
  })

  it('goes back to the map when the marker is gone', async () => {
    const page = await open('/en/map')
    await loaded(page)
    await vi.waitFor(() => expect(page.find('[data-map]').exists()).toBe(true))
    const marker = page.get<HTMLElement>('[data-select]')
    marker.element.focus()
    await marker.trigger('click')
    await vi.waitFor(() => expect(document.activeElement?.tagName).toBe('H2'))
    marker.element.remove()
    await panel(page).get('h2').trigger('keydown', { key: 'Escape' })
    expect(document.activeElement?.tagName).toBe('CANVAS')
    page.unmount()
  })

  it('shows a point of the sea by its coordinates', async () => {
    const page = await open('/pl/map')
    await loaded(page)
    await vi.waitFor(() => expect(page.find('[data-map]').exists()).toBe(true))
    const canvas = page.get<HTMLElement>('canvas')
    canvas.element.focus()
    await canvas.trigger('click')
    await vi.waitFor(() => expect(text(panel(page))).toContain('6,8 °C'))
    expect(text(panel(page).get('h2'))).toBe('54,9° N, 18,9° E')
    expect(panel(page).get('a').attributes('href')).toBe('/pl/place/@54.9,18.9')
    expect(asked.sort()).toEqual([
      '/forecast?lat=54.9&lon=18.9',
      '/places/nearest?lat=54.9&lon=18.9&lang=pl'
    ])
    await vi.waitFor(() =>
      expect(useRouter().currentRoute.value.query).toEqual({ at: '54.9,18.9' })
    )
    await panel(page).get('button[aria-label="Zamknij"]').trigger('click')
    expect(panel(page).exists()).toBe(false)
    expect(document.activeElement).toBe(canvas.element)
    page.unmount()
  })

  it('opens and changes the place with the address, and leaves focus alone', async () => {
    nearest = () => json(KRAKOW)
    const page = await open('/en/map?at=50.0612,19.9366')
    await vi.waitFor(() => expect(panel(page).get('h2').text()).toBe('Kraków'))
    expect(panel(page).get('a').attributes('href')).toBe('/en/place/@50.06,19.94')
    expect(document.activeElement).toBe(document.body)
    // What a click on "Map" in the header does.
    await useRouter().push('/en/map')
    await vi.waitFor(() => expect(panel(page).exists()).toBe(false))
    page.unmount()
  })

  it.each(['abc', '999,0', '50', '0', '50.06,19.94,1'])(
    'ignores what is not a place in the address: at=%s',
    async (at) => {
      const page = await open(`/en/map?at=${at}`)
      await loaded(page)
      // 50 has the form of an id: the API does not know it.
      if (at === '50') {
        await vi.waitFor(() => expect(panel(page).get('h2').text()).toBe('Place not found'))
      } else {
        expect(panel(page).exists()).toBe(false)
        expect(asked).toEqual([])
      }
      expect(page.find('table').exists()).toBe(true)
      page.unmount()
    }
  )

  it('keeps the hour and the point when both change at once', async () => {
    const page = await open('/en/map')
    await loaded(page)
    await vi.waitFor(() => expect(page.find('[data-map]').exists()).toBe(true))
    await page.get('input[type="range"]').setValue('7')
    await page.get('[data-select]').trigger('click')
    const { currentRoute } = useRouter()
    await vi.waitFor(() => expect(currentRoute.value.query).toEqual({ h: '7', at: '3094802' }))
    await new Promise((resolve) => setTimeout(resolve, 400))
    expect(currentRoute.value.query).toEqual({ h: '7', at: '3094802' })
    expect(page.get<HTMLInputElement>('input[type="range"]').element.value).toBe('7')
    page.unmount()
  })

  it('says why the weather of a point is missing, and asks again', async () => {
    forecast = () => json({ error: 'too_many_new_places', message: 'x' }, 429)
    const page = await open('/en/map?at=54.9,18.9')
    await vi.waitFor(() => expect(panel(page).find('[role="alert"]').exists()).toBe(true))
    expect(panel(page).get('[role="alert"]').text()).toContain('Too many requests')
    forecast = () => json(forecastFixture())
    await panel(page).get('[role="alert"] button').trigger('click')
    expect(document.activeElement).toBe(panel(page).get('h2').element)
    await vi.waitFor(() => expect(text(panel(page))).toContain('6.8 °C'))
    expect(panel(page).find('[role="alert"]').exists()).toBe(false)
    page.unmount()
  })

  it('keeps the slider and the table without WebGL 2', async () => {
    const page = await open('/en/map')
    await loaded(page)
    await vi.waitFor(() => expect(page.find('[data-map]').exists()).toBe(true))
    await page.get('[data-unsupported]').trigger('click')
    expect(page.find('[data-map]').exists()).toBe(false)
    expect(page.get('[role="alert"]').text()).toContain('WebGL 2')
    expect(page.find('table').exists()).toBe(true)
    expect(page.find('input[type="range"]').exists()).toBe(true)
    page.unmount()
  })

  it('says why there is no data, and asks again', async () => {
    answer = () => json({ error: 'source_unavailable', message: 'x' }, 503)
    const page = await open('/en/map')
    await vi.waitFor(() => expect(page.find('[role="alert"]').exists()).toBe(true))
    expect(page.find('table').exists()).toBe(false)
    expect(page.text()).not.toContain('Click the map')
    answer = () => json(mapFixture(undefined, start()))
    expect(page.find('[data-map]').exists()).toBe(false)
    await page.get('[role="alert"] button').trigger('click')
    expect(document.activeElement?.id).toBe('main')
    await loaded(page)
    expect(page.get('main [role="status"]').text()).toBe('Weather in the cities loaded.')
    expect(page.find('[role="alert"]').exists()).toBe(false)
    page.unmount()
  })

  it('says when every forecast it got is over', async () => {
    answer = () => json(mapFixture(undefined, start() - 60 * HOUR_MS))
    const page = await open('/en/map')
    await vi.waitFor(() => expect(page.text()).toContain('no current forecast'))
    expect(page.find('table').exists()).toBe(false)
    page.unmount()
  })
})
