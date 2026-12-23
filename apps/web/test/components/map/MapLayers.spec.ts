import { mockComponent, mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp, useRouter } from '#imports'
import App from '~/app.vue'
import type { MapOverlay } from '~/utils/map-style'
import { expectNoAxeViolations } from '../../axe'
import { mapFixture } from '../../map-fixture'
import { AREAS, airStationsFixture, riversFixture } from '../../map-layers-fixture'
import {
  droughtFixture,
  riseFixture,
  warningFixture,
  warningsFixture
} from '../../warnings-fixture'

const HOUR_MS = 3_600_000
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

// The map itself has its own test, with a stand-in for MapLibre.
mockComponent('WeatherMap', {
  props: ['cities', 'time', 'chosen', 'overlay', 'waiting'],
  emits: ['select', 'pick', 'item', 'unsupported'],
  template: `<div data-map :data-cities="cities.length" :data-waiting="waiting" :data-chosen="JSON.stringify(chosen)" :data-overlay="JSON.stringify(overlay)">
    <canvas tabindex="0" @click="$emit('pick', 54.9012, 18.8967)" />
    <button data-item @click="$emit('item', '1811')">Mielec</button>
    <button data-calm @click="$emit('item', '1465')">Warszawa</button>
    <button data-unsupported @click="$emit('unsupported')">x</button>
  </div>`
})
const { areas } = vi.hoisted(() => ({ areas: { load: vi.fn() } }))
vi.mock('~/utils/county-areas', () => ({ loadCountyAreas: () => areas.load() }))

let warnings: () => Response
let air: () => Response
let rivers: () => Response
let asked: string[]

beforeEach(() => {
  const now = Date.now()
  asked = []
  areas.load.mockReset().mockResolvedValue(AREAS)
  warnings = () =>
    json(
      warningsFixture(
        [
          warningFixture({ id: 'a', level: 3, event: 'Burze z gradem', counties: ['1261'] }, now),
          warningFixture({ id: 'b' }, now)
        ],
        { now, rivers: [riseFixture({}, now), droughtFixture({}, now)] }
      )
    )
  air = () => json(airStationsFixture(now))
  rivers = () => json(riversFixture(now))
  const noted = (path: string, reply: () => Response) =>
    registerEndpoint(path, () => {
      asked.push(path)
      return reply()
    })
  noted('/api/map/cities', () => json(mapFixture(undefined, Math.floor(now / HOUR_MS) * HOUR_MS)))
  noted('/api/warnings', () => warnings())
  noted('/api/air/stations', () => air())
  noted('/api/rivers', () => rivers())
  noted('/api/forecast', () => json({ error: 'source_unavailable', message: 'x' }, 503))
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
const text = (part: { text: () => string }) => part.text().replaceAll('\u00a0', ' ')
const shows = (page: Page, part: string) =>
  vi.waitFor(() => expect(text(page.get('main'))).toContain(part))
const map = (page: Page) =>
  vi.waitFor(() => {
    const found = page.get('[data-map]')
    expect(found.attributes('data-overlay')).toMatch(/^{/)
    return found
  })
const overlay = async (page: Page) =>
  JSON.parse((await map(page)).attributes('data-overlay')!) as MapOverlay
const legend = (page: Page) =>
  page.findAll('ul[aria-label="Legend"] li, ul[aria-label="Legenda"] li').map((item) => text(item))
const panel = (page: Page) => page.find('section:has(h2[tabindex="-1"])')

describe('the layers of the map page', () => {
  it('start with the weather, and ask for nothing else', async () => {
    const page = await open('/en/map')
    await vi.waitFor(() => expect(page.find('table').exists()).toBe(true))
    const radios = page.findAll('[role="radio"]')
    expect(radios.map((radio) => [radio.text(), radio.attributes('aria-checked')])).toEqual([
      ['Weather', 'true'],
      ['Warnings', 'false'],
      ['Air', 'false'],
      ['Rivers', 'false']
    ])
    expect(asked).toEqual(['/api/map/cities'])
    expect(areas.load).not.toHaveBeenCalled()
    page.unmount()
  })

  it('show the warnings: counties in colours, a legend and both lists', async () => {
    const page = await open('/pl/map?layer=warnings')
    await shows(page, 'Ostrzeżenie 3. stopnia: Burze z gradem')
    const { kind, items } = await overlay(page)
    expect(kind).toBe('areas')
    expect(items.map(({ id, tone }) => [id, tone])).toEqual([
      ['1261', 'bad'],
      ['1811', 'severe'],
      ['1465', 'none']
    ])
    expect(legend(page)).toEqual(['1. stopień (0)', '2. stopień (1)', '3. stopień (1)'])
    expect((await map(page)).attributes('data-cities')).toBe('0')
    // The slider, the markers and their table are the weather's.
    expect(page.find('input[type="range"]').exists()).toBe(false)
    expect(page.find('table').exists()).toBe(false)
    const lists = page.findAll('main details').map((item) => text(item))
    expect(lists).toHaveLength(4)
    expect(lists[1]).toContain('Silny wiatr')
    expect(lists[1]).toContain('powiaty: 2')
    expect(lists[1]).toContain('małopolskie (1): Kraków')
    expect(lists[1]).toContain('podkarpackie (1): mielecki')
    expect(lists[2]).toContain('zlewnia Soły; zlewnia górnej Odry')
    expect(lists[3]).toContain('Susza hydrologiczna')
    expect(page.get('main [role="status"]').text()).toBe('Ostrzeżenia wczytane.')
    await expectNoAxeViolations(document.body)
    page.unmount()
  })

  it('open the warnings of a county, also of one without any, and close with Escape', async () => {
    const page = await open('/en/map?layer=warnings')
    await map(page)
    const county = page.get<HTMLElement>('[data-item]')
    county.element.focus()
    await county.trigger('click')
    await vi.waitFor(() => expect(document.activeElement?.tagName).toBe('H2'))
    expect(panel(page).get('h2').text()).toBe('mielecki county')
    expect(text(panel(page))).toContain('Level 2 warning: Strong wind')
    expect((await overlay(page)).items.filter((item) => 'chosen' in item && item.chosen)).toEqual([
      expect.objectContaining({ id: '1811' })
    ])
    await expectNoAxeViolations(document.body)
    await page.get('[data-calm]').trigger('click')
    await vi.waitFor(() => expect(panel(page).get('h2').text()).toBe('city of Warszawa'))
    expect(text(panel(page))).toContain('No weather warnings from IMGW (city of Warszawa).')
    county.element.focus()
    await county.trigger('click')
    await vi.waitFor(() => expect(document.activeElement?.tagName).toBe('H2'))
    await panel(page).get('h2').trigger('keydown', { key: 'Escape' })
    expect(panel(page).exists()).toBe(false)
    expect(document.activeElement).toBe(county.element)
    page.unmount()
  })

  it('do not say there are no warnings when they could not be checked', async () => {
    warnings = () => json({ error: 'source_unavailable', message: 'x' }, 503)
    const page = await open('/en/map?layer=warnings')
    await shows(page, 'The weather warnings could not be checked.')
    expect(text(page.get('main'))).toContain('The river warnings could not be checked.')
    expect(text(page.get('main'))).not.toMatch(/No (weather|river) warnings/)
    expect(legend(page)).toEqual([])
    // Said at once, over a map without colours; the status has nothing to add.
    const alert = page.get('[role="alert"]')
    expect(text(alert)).toContain('No colours on the map does not mean no warnings.')
    expect(page.get('main [role="status"]').text()).toBe('')
    warnings = () => json(warningsFixture([warningFixture({ id: 'b' }, Date.now())]))
    await alert.get('button').trigger('click')
    expect(document.activeElement?.id).toBe('main')
    await shows(page, 'counties: 2')
    expect(page.find('[role="alert"]').exists()).toBe(false)
    page.unmount()
  })

  it('say of an empty list from when it is, and that one read in part may lack some', async () => {
    const now = Date.now()
    warnings = () => json(warningsFixture([], { now, stale: true }))
    const old = await open('/en/map?layer=warnings')
    await shows(old, 'No weather warnings from IMGW anywhere in Poland, data from')
    expect(text(old.get('main'))).toContain('We could not get newer ones just now.')
    expect(text(old.get('main'))).toContain('No river warnings from IMGW anywhere in Poland, data')
    old.unmount()
    warnings = () => json(warningsFixture([], { now, complete: false }))
    const partial = await open('/en/map?layer=warnings')
    await shows(partial, 'Not all of IMGW’s weather warnings could be read')
    expect(text(partial.get('main'))).toContain('Not all of IMGW’s river warnings could be read')
    expect(text(partial.get('main'))).not.toMatch(/No (weather|river) warnings/)
    partial.unmount()
  })

  it('keep the list when the borders do not load, and try them again', async () => {
    areas.load.mockRejectedValueOnce(new Error('offline'))
    const page = await open('/en/map?layer=warnings')
    await shows(page, 'The county borders could not be loaded.')
    await shows(page, 'counties: 2')
    await page.get('[role="alert"] button').trigger('click')
    // The button is gone with the message, and the focus is not lost with it.
    expect(document.activeElement?.id).toBe('main')
    expect((await overlay(page)).items).toHaveLength(3)
    expect(page.find('[role="alert"]').exists()).toBe(false)
    page.unmount()
  })

  it('show the air stations, the worst first, and one chosen in the table', async () => {
    const page = await open('/pl/map?layer=air')
    await vi.waitFor(() => expect(page.find('tbody').exists()).toBe(true))
    const rows = page.findAll('tbody tr').map((row) => row.findAll('th, td').slice(0, 2))
    expect(rows.map((cells) => cells.map(text))).toEqual([
      ['Rybnik', 'Zły'],
      ['Kraków, Aleja', 'Dobry'],
      ['Tarnów', 'brak indeksu']
    ])
    // The worst is drawn last, over the others.
    expect((await overlay(page)).items.map(({ id }) => id)).toEqual(['3', '1', '2'])
    expect(legend(page)).toContain('zły lub bardzo zły (1)')
    expect(text(page.get('main'))).toContain('Główny Inspektorat Ochrony Środowiska')
    const name = page.get<HTMLElement>('tbody button')
    name.element.focus()
    await name.trigger('click')
    await vi.waitFor(() => expect(document.activeElement?.tagName).toBe('H2'))
    expect(panel(page).get('h2').text()).toBe('Rybnik')
    expect(text(panel(page))).toMatch(/śląskie.*Zły.*Polski indeks, pomiar/)
    expect(panel(page).get('a').attributes('href')).toBe('/pl/place/@50.06,19.93')
    expect(page.get('[data-map]').attributes('data-chosen')).toBe(
      '{"kind":"coords","lat":50.06,"lon":19.93}'
    )
    await expectNoAxeViolations(document.body)
    await panel(page).get('button[aria-label="Zamknij"]').trigger('click')
    expect(document.activeElement).toBe(name.element)
    page.unmount()
  })

  it('show the gauges, by voivodeship when asked', async () => {
    const page = await open('/en/map?layer=rivers')
    await vi.waitFor(() => expect(page.find('tbody').exists()).toBe(true))
    const rows = () =>
      page.findAll('tbody tr').map((row) => row.findAll('th, td').map((cell) => text(cell)))
    expect(rows()).toEqual([
      ['Brynica, Brynica', '186 cm warning', '+12 cm'],
      ['Wisłoka, Mielec 2', '232 cm', '-18 cm'],
      ['Solinka, Cisna', 'no measurement', '—']
    ])
    expect(legend(page)).toContain('warning level (1)')
    await page.get('select').setValue('24')
    expect(rows()).toHaveLength(1)
    expect(text(page.get('caption'))).toContain('1 of 1 shown')
    await page.get('tbody button').trigger('click')
    await vi.waitFor(() => expect(panel(page).exists()).toBe(true))
    expect(panel(page).get('h2').text()).toBe('Brynica')
    expect(text(panel(page))).toContain('gauge Brynica, Silesia')
    expect(text(panel(page))).toContain('12 cm higher than a day ago')
    await expectNoAxeViolations(document.body)
    page.unmount()
  })

  it('show fifteen stations first, and go on from there with the keyboard', async () => {
    const body = airStationsFixture(Date.now())
    const stations = Array.from({ length: 20 }, (_, i) => ({
      ...body.stations[0]!,
      id: i + 1,
      name: `Stacja ${String(i + 1).padStart(2, '0')}`
    }))
    air = () => json({ ...body, stations })
    const page = await open('/pl/map?layer=air')
    await vi.waitFor(() => expect(page.findAll('tbody tr')).toHaveLength(15))
    const all = page.findAll('button').find((button) => button.text() === 'Pokaż wszystkie (20)')!
    await all.trigger('click')
    await vi.waitFor(() => expect(document.activeElement?.textContent.trim()).toBe('Stacja 16'))
    expect(page.findAll('tbody tr')).toHaveLength(20)
    page.unmount()
  })

  it('have no use for a point from the address', async () => {
    const page = await open('/en/map?layer=air&at=54.9,18.9')
    await vi.waitFor(() => expect(page.find('tbody').exists()).toBe(true))
    expect(page.get('[data-map]').attributes('data-chosen')).toBe('null')
    expect(asked).toContain('/api/air/stations')
    expect(asked).not.toContain('/api/forecast')
    page.unmount()
  })

  it('call a gauge without a river by its own name', async () => {
    const body = riversFixture(Date.now())
    rivers = () => json({ ...body, gauges: [{ ...body.gauges[0]!, name: 'Gdańsk', river: null }] })
    const page = await open('/en/map?layer=rivers')
    await vi.waitFor(() => expect(page.find('tbody').exists()).toBe(true))
    expect(page.get('tbody th').text()).toBe('Gdańsk')
    await page.get('tbody button').trigger('click')
    await vi.waitFor(() => expect(panel(page).exists()).toBe(true))
    expect(panel(page).get('h2').text()).toBe('Gdańsk')
    expect(text(page.get('main'))).not.toContain('null')
    page.unmount()
  })

  it('keep the layer in the address, and leave the other layers’ panels behind', async () => {
    const page = await open('/en/map?layer=rivers&h=5')
    await vi.waitFor(() => expect(page.find('tbody').exists()).toBe(true))
    await page.get('tbody button').trigger('click')
    await vi.waitFor(() => expect(panel(page).exists()).toBe(true))
    const { currentRoute, push } = useRouter()
    await page.findAll('[role="radio"]')[2]!.trigger('click')
    await vi.waitFor(() => expect(currentRoute.value.query).toEqual({ layer: 'air', h: '5' }))
    await shows(page, 'GIOŚ stations')
    expect(panel(page).exists()).toBe(false)
    // What a click on "Map" in the header does.
    await push('/en/map')
    await vi.waitFor(() => expect(page.find('input[type="range"]').exists()).toBe(true))
    await page.findAll('[role="radio"]')[1]!.trigger('click')
    await vi.waitFor(() => expect(currentRoute.value.query).toEqual({ layer: 'warnings' }))
    page.unmount()
  })

  it('say from when the data is, and why there is none', async () => {
    rivers = () => json(riversFixture(Date.now(), true))
    air = () => json({ error: 'source_unavailable', message: 'x' }, 503)
    const page = await open('/en/map?layer=rivers')
    await shows(page, 'We could not get newer ones just now.')
    await page.findAll('[role="radio"]')[2]!.trigger('click')
    await vi.waitFor(() => expect(page.find('[role="alert"]').exists()).toBe(true))
    expect(page.get('[role="alert"]').text()).toContain('The air measurements could not be')
    expect(page.find('table').exists()).toBe(false)
    air = () => json(airStationsFixture(Date.now()))
    await page.get('[role="alert"] button').trigger('click')
    await vi.waitFor(() => expect(page.find('tbody').exists()).toBe(true))
    page.unmount()
  })

  it('picks no point beside the stations, and works without WebGL 2', async () => {
    const page = await open('/en/map?layer=rivers')
    await map(page)
    await page.get('canvas').trigger('click')
    expect(panel(page).exists()).toBe(false)
    expect(useRouter().currentRoute.value.query).toEqual({ layer: 'rivers' })
    await page.get('[data-unsupported]').trigger('click')
    expect(page.get('[role="alert"]').text()).toContain('in the table or the list')
    expect(page.find('tbody').exists()).toBe(true)
    page.unmount()
  })
})
