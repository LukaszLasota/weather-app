import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import { useNuxtApp } from '#imports'
import WeatherMap from '~/components/map/WeatherMap.client.vue'
import { useSettingsStore } from '~/stores/settings'
import { cityValues } from '~/utils/map'
import { expectNoAxeViolations } from '../../axe'
import { MAP_START, mapFixture, markerName } from '../../map-fixture'

// MapLibre draws with WebGL, which happy-dom does not have: a stand-in keeps
// what the component asks of it. The real map is checked in the browser.
const gl = vi.hoisted(() => {
  class GPUInitializationError extends Error {}
  type Handler = (event?: unknown) => void
  class FakeMap {
    static last: FakeMap
    static failure: Error | null = null
    handlers: Record<string, Handler[]> = {}
    removed = false
    canvas = Object.assign(document.createElement('canvas'), { focus: vi.fn() })
    jumps: { center: [number, number] }[] = []
    /** Pixels per degree. */
    scale = 100
    styles: (string | null)[] = []
    flights: { center: [number, number]; zoom: number }[] = []
    touchZoomRotate = { disableRotation: () => {} }
    keyboard = { disableRotation: () => {} }
    constructor(readonly options: { container: HTMLElement; locale: Record<string, string> }) {
      if (FakeMap.failure) throw FakeMap.failure
      FakeMap.last = this
    }
    on(event: string, handler: Handler) {
      ;(this.handlers[event] ??= []).push(handler)
    }
    fire(type: string, event?: unknown) {
      for (const handler of this.handlers[type] ?? []) handler(event)
    }
    setStyle(url: string | null) {
      this.styles.push(url)
    }
    project({ lng, lat }: { lng: number; lat: number }) {
      return { x: lng * this.scale, y: -lat * this.scale }
    }
    /** The view: Poland. */
    getBounds() {
      return {
        contains: ([lon, lat]: [number, number]) => lon > 14 && lon < 24.2 && lat > 49 && lat < 55
      }
    }
    jumpTo(options: { center: [number, number] }) {
      this.jumps.push(options)
    }
    easeTo = vi.fn()
    zoomIn = vi.fn()
    zoomOut = vi.fn()
    flyTo(options: { center: [number, number]; zoom: number }) {
      this.flights.push(options)
    }
    getCanvas() {
      return this.canvas
    }
    remove() {
      this.removed = true
    }
  }
  class Marker {
    position = { lng: 0, lat: 0 }
    static last: Marker
    constructor(readonly options: { element: HTMLElement }) {
      Marker.last = this
    }
    setLngLat([lng, lat]: [number, number]) {
      this.position = { lng, lat }
      return this
    }
    getLngLat() {
      return this.position
    }
    addTo(map: FakeMap) {
      map.options.container.append(this.options.element)
      return this
    }
    remove() {
      this.options.element.remove()
    }
  }
  return { GPUInitializationError, Map: FakeMap, Marker, setWorkerUrl: vi.fn() }
})
vi.mock('maplibre-gl', () => gl)

const LIGHT = 'https://tiles.openfreemap.org/styles/positron'
const time = '2026-12-23T15:00'
const cities = cityValues(mapFixture().cities, MAP_START)

async function mounted(props: InstanceType<typeof WeatherMap>['$props'] = { cities, time }) {
  const wrapper = await mountSuspended(WeatherMap, { props, attachTo: document.body })
  await vi.waitFor(() => expect(gl.setWorkerUrl).toHaveBeenCalled())
  await nextTick()
  return wrapper
}
const markers = () =>
  [...document.querySelectorAll<HTMLElement>('.weather-map button')].map((button) => ({
    name: button.children[1]!.textContent,
    hidden: button.classList.contains('invisible')
  }))

beforeEach(() => {
  // Every marker is 60 × 50 pixels.
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(60)
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockReturnValue(50)
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  gl.setWorkerUrl.mockClear()
  gl.Map.failure = null
  useSettingsStore().theme = 'system'
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

describe('WeatherMap', () => {
  it('puts a button for every city on the map, and reports a click', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await mounted()
    expect(markers().map((m) => m.name)).toEqual(['Warszawa', 'Kraków', 'Toruń'])
    expect(gl.Map.last.options.locale['Map.Title']).toMatch(/^Mapa pogody\./)
    document.querySelectorAll<HTMLElement>('.weather-map button')[1]!.click()
    expect(wrapper.emitted('select')).toEqual([[3094802]])
    await expectNoAxeViolations(document.body, { isolated: true })
    wrapper.unmount()
  })

  it('shows the values of the hour it is given', async () => {
    const wrapper = await mounted()
    const label = () => markerName(document.querySelector('.weather-map button')!)
    expect(label()).toBe('-2° Warszawa no precipitation, 15:00')
    await wrapper.setProps({
      cities: cityValues(mapFixture().cities, MAP_START + 3_600_000),
      time: '2026-12-23T16:00'
    })
    expect(label()).toBe('-1° Warszawa 0.2 mm of precipitation, 16:00')
    // The same cities: the markers and the background stay.
    expect(gl.Map.last.styles).toHaveLength(1)
    wrapper.unmount()
  })

  it('reports a click on the map as a point, but not a double click or one on a marker', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = await mountSuspended(WeatherMap, { props: { cities, time } })
    await vi.waitFor(() => expect(gl.setWorkerUrl).toHaveBeenCalled())
    await nextTick()
    const map = gl.Map.last
    const click = (target: Element, lng = 18.9) =>
      map.fire('click', {
        lngLat: { wrap: () => ({ lat: 54.9, lng }) },
        originalEvent: { target }
      })
    click(document.createElement('button'))
    vi.advanceTimersByTime(1000)
    expect(wrapper.emitted('pick')).toBeUndefined()
    // The first click of two: the map starts to zoom.
    click(map.canvas)
    map.fire('movestart')
    vi.advanceTimersByTime(1000)
    expect(wrapper.emitted('pick')).toBeUndefined()
    click(map.canvas, 18)
    click(map.canvas)
    vi.advanceTimersByTime(300)
    const picks = wrapper.emitted('pick')
    expect(picks).toEqual([[54.9, 18.9]])
    click(map.canvas)
    wrapper.unmount()
    vi.advanceTimersByTime(1000)
    expect(picks).toHaveLength(1)
  })

  it('forgets a click on the map when a city is chosen or the panel closed right after', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    const wrapper = await mountSuspended(WeatherMap, {
      props: { cities, time, chosen: { kind: 'id', id: 756135 } },
      attachTo: document.body
    })
    await vi.waitFor(() => expect(gl.setWorkerUrl).toHaveBeenCalled())
    await nextTick()
    const map = gl.Map.last
    const click = () =>
      map.fire('click', {
        lngLat: { wrap: () => ({ lat: 54.9, lng: 18.9 }) },
        originalEvent: { target: map.canvas }
      })
    click()
    document.querySelector<HTMLElement>('.weather-map button')!.click()
    vi.advanceTimersByTime(1000)
    expect(wrapper.emitted('select')).toHaveLength(1)
    expect(wrapper.emitted('pick')).toBeUndefined()
    click()
    await wrapper.setProps({ chosen: null })
    vi.advanceTimersByTime(1000)
    expect(wrapper.emitted('pick')).toBeUndefined()
    wrapper.unmount()
  })

  it('marks the chosen city, or the picked point with a pin', async () => {
    const wrapper = await mounted()
    const current = () =>
      [...document.querySelectorAll('.weather-map [aria-current="true"]')].map(
        (button) => button.children[1]!.textContent
      )
    const pins = () => document.querySelectorAll('.weather-map [aria-label="The chosen place"]')
    await wrapper.setProps({ chosen: { kind: 'id', id: 3094802 } })
    expect(current()).toEqual(['Kraków'])
    expect(pins()).toHaveLength(0)
    await wrapper.setProps({ chosen: { kind: 'coords', lat: 54.9, lon: 18.9 } })
    expect(current()).toEqual([])
    expect(pins()).toHaveLength(1)
    expect(gl.Marker.last.position).toEqual({ lng: 18.9, lat: 54.9 })
    await expectNoAxeViolations(document.body, { isolated: true })
    await wrapper.setProps({ chosen: null })
    expect(pins()).toHaveLength(0)
    // In view already: the map stays where it is.
    expect(gl.Map.last.jumps).toEqual([])
    wrapper.unmount()
  })

  it('keeps the chosen city when there is no room for all', async () => {
    const wrapper = await mounted()
    await wrapper.setProps({ chosen: { kind: 'id', id: 3083271 } })
    gl.Map.last.scale = 1
    gl.Map.last.fire('zoom')
    await nextTick()
    expect(
      markers()
        .filter((m) => !m.hidden)
        .map((m) => m.name)
    ).toEqual(['Toruń'])
    wrapper.unmount()
  })

  it('keeps the marker with the focus even beside the chosen city', async () => {
    const wrapper = await mounted()
    await wrapper.setProps({ chosen: { kind: 'id', id: 756135 } })
    const krakow = document.querySelectorAll<HTMLElement>('.weather-map button')[1]!
    krakow.focus()
    gl.Map.last.scale = 1
    gl.Map.last.fire('zoom')
    await nextTick()
    expect(
      markers()
        .filter((m) => !m.hidden)
        .map((m) => m.name)
    ).toEqual(['Kraków'])
    expect(document.activeElement).toBe(krakow)
    wrapper.unmount()
  })

  it('starts at a point of the address outside Poland', async () => {
    const wrapper = await mounted({
      cities,
      time,
      chosen: { kind: 'coords', lat: 35.68, lon: 139.69 }
    })
    expect(gl.Map.last.jumps).toEqual([{ center: [139.69, 35.68] }])
    expect(gl.Marker.last.position).toEqual({ lng: 139.69, lat: 35.68 })
    wrapper.unmount()
  })

  it('hides the markers without room until the map is closer', async () => {
    const wrapper = await mounted()
    const map = gl.Map.last
    expect(markers().map((m) => m.hidden)).toEqual([false, false, false])
    map.scale = 15
    map.fire('zoom')
    await nextTick()
    // Toruń, 2.4° west and 0.8° north of Warsaw, would cover it.
    expect(markers().map((m) => m.hidden)).toEqual([false, true, true])
    map.scale = 100
    map.fire('zoom')
    await nextTick()
    expect(markers().map((m) => m.hidden)).toEqual([false, false, false])
    wrapper.unmount()
  })

  it('makes room again when a marker gets wider with the hour', async () => {
    const wrapper = await mounted()
    gl.Map.last.scale = 25
    gl.Map.last.fire('zoom')
    await nextTick()
    expect(markers().map((m) => m.hidden)).toEqual([false, false, false])
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(70)
    await wrapper.setProps({ cities: cityValues(mapFixture().cities, MAP_START + 3_600_000) })
    await nextTick()
    expect(markers().map((m) => m.hidden)).toEqual([false, false, true])
    wrapper.unmount()
  })

  it('takes cities that come later, and changes the background with the theme', async () => {
    useSettingsStore().theme = 'light'
    const wrapper = await mounted({ cities: [], time: '' })
    const map = gl.Map.last
    expect(markers()).toEqual([])
    // The background waits for the cities, to leave their labels out.
    expect(map.styles).toEqual([])
    await wrapper.setProps({ cities, time })
    await nextTick()
    expect(markers()).toHaveLength(3)
    useSettingsStore().theme = 'dark'
    await nextTick()
    expect(map.styles.at(-1)).toBe('https://tiles.openfreemap.org/styles/dark')
    expect(gl.Map.last).toBe(map)
    wrapper.unmount()
    expect(map.removed).toBe(true)
  })

  it.each([
    ['its style', { error: { url: LIGHT } }],
    ['the style of the theme before', { error: { url: LIGHT.replace('positron', 'dark') } }],
    ['the end of its style', { error: new SyntaxError('Unexpected end of JSON input') }],
    ['the description of its tiles', { error: new Error('x'), sourceId: 'openmaptiles' }]
  ])('says when the background is missing without %s, and tries again', async (_, event) => {
    useSettingsStore().theme = 'light'
    const wrapper = await mounted()
    const map = gl.Map.last
    map.fire('error', event)
    await nextTick()
    expect(wrapper.get('[role="alert"]').text()).toContain('background did not load')
    expect(markers()).toHaveLength(3)
    await wrapper.get('[role="alert"] button').trigger('click')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    // From nothing: MapLibre would keep waiting for the style that failed.
    expect(map.styles).toEqual([LIGHT, null, LIGHT])
    expect(map.canvas.focus).toHaveBeenCalled()
    wrapper.unmount()
  })

  it.each([
    ['a single tile', { error: { url: LIGHT }, sourceId: 'openmaptiles', tile: {} }],
    ['the icons', { error: { url: 'https://tiles.openfreemap.org/sprites/x.png' } }]
  ])('says nothing when %s did not load', async (_, event) => {
    useSettingsStore().theme = 'light'
    const wrapper = await mounted()
    gl.Map.last.fire('error', event)
    await nextTick()
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    wrapper.unmount()
  })

  it('keeps the marker with the focus when the map moves away', async () => {
    const wrapper = await mounted()
    document.querySelectorAll<HTMLElement>('.weather-map button')[2]!.focus()
    gl.Map.last.scale = 15
    gl.Map.last.fire('zoom')
    await nextTick()
    expect(markers()).toEqual([
      { name: 'Warszawa', hidden: true },
      { name: 'Kraków', hidden: true },
      { name: 'Toruń', hidden: false }
    ])
    wrapper.unmount()
  })

  it('reports a browser without WebGL 2', async () => {
    gl.Map.failure = new gl.GPUInitializationError('no WebGL2')
    const wrapper = await mounted()
    expect(wrapper.emitted('unsupported')).toHaveLength(1)
    wrapper.unmount()
  })

  it('moves to a marker outside the view when it gets the focus', async () => {
    const box = (left: number) => ({ left, right: left + 60, top: 10, bottom: 60 }) as DOMRect
    let marker = box(20)
    vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (
      this: HTMLElement
    ) {
      const view = { left: 0, right: 400, top: 0, bottom: 400 } as DOMRect
      return this.classList.contains('weather-map') ? view : marker
    })
    const wrapper = await mounted()
    const krakow = document.querySelectorAll<HTMLElement>('.weather-map button')[1]!
    krakow.focus()
    expect(gl.Map.last.easeTo).not.toHaveBeenCalled()
    krakow.blur()
    marker = box(380)
    krakow.focus()
    expect(gl.Map.last.easeTo).toHaveBeenCalledWith({ center: { lng: 19.93658, lat: 50.06143 } })
    wrapper.unmount()
  })

  it('zooms with its buttons', async () => {
    const wrapper = await mounted()
    await wrapper.get('button[aria-label="Zoom in"]').trigger('click')
    await wrapper.get('button[aria-label="Zoom out"]').trigger('click')
    expect(gl.Map.last.zoomIn).toHaveBeenCalledTimes(1)
    expect(gl.Map.last.zoomOut).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('moves to the visitor on request, or says why it cannot', async () => {
    const getCurrentPosition = vi.fn<Geolocation['getCurrentPosition']>()
    vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } })
    const wrapper = await mounted()
    const button = wrapper.get('button[aria-label="Show my location"]')
    await button.trigger('click')
    getCurrentPosition.mock.calls[0]![1]!({ code: 1 } as GeolocationPositionError)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(gl.Map.last.flights).toEqual([])

    await button.trigger('click')
    getCurrentPosition.mock.calls[1]![0]({
      coords: { latitude: 50.1, longitude: 19.9 }
    } as GeolocationPosition)
    await vi.waitFor(() => expect(gl.Map.last.flights).toEqual([{ center: [19.9, 50.1], zoom: 9 }]))
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
    expect(document.querySelector('[role="img"][aria-label="Your location"]')).not.toBeNull()
    expect(wrapper.get('[role="status"]').text()).toBe('The map shows your area.')

    // Asked again somewhere else: the same marker moves there.
    await button.trigger('click')
    expect(wrapper.get('[role="status"]').text()).toBe('')
    getCurrentPosition.mock.calls[2]![0]({
      coords: { latitude: 52.2, longitude: 21 }
    } as GeolocationPosition)
    await vi.waitFor(() => expect(gl.Map.last.flights).toHaveLength(2))
    expect(document.querySelectorAll('[role="img"][aria-label="Your location"]')).toHaveLength(1)
    expect(gl.Marker.last.position).toEqual({ lng: 21, lat: 52.2 })
    wrapper.unmount()
  })
})
