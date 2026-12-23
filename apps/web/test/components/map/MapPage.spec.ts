import { mockComponent, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp, useRouter } from '#imports'
import App from '~/app.vue'
import { mapFixture } from '../../map-fixture'
import { expectNoAxeViolations } from '../../axe'

const HOUR_MS = 3_600_000
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

// The map itself has its own test, with a stand-in for MapLibre.
mockComponent('WeatherMap', {
  props: ['cities', 'time'],
  emits: ['select', 'unsupported'],
  template: `<div data-map :data-cities="cities.length" :data-time="time">
    <button data-select @click="$emit('select', 3094802)">Kraków</button>
    <button data-unsupported @click="$emit('unsupported')">x</button>
  </div>`
})

let answer: () => Response
const start = () => Math.floor(Date.now() / HOUR_MS) * HOUR_MS

beforeEach(() => {
  answer = () => json(mapFixture(undefined, start()))
  registerEndpoint('/api/map/cities', () => answer())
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

  it('opens the forecast of a city chosen on the map', async () => {
    const page = await open('/en/map')
    await loaded(page)
    await vi.waitFor(() => expect(page.find('[data-map]').exists()).toBe(true))
    await page.get('[data-select]').trigger('click')
    await vi.waitFor(() =>
      expect(useRouter().currentRoute.value.path).toBe('/en/place/3094802-krakow')
    )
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
