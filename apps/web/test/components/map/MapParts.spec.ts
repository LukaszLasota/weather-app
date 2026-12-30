import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, describe, expect, it } from 'vitest'
import { useNuxtApp } from '#imports'
import CityMarker from '~/components/map/CityMarker.vue'
import MapCityTable from '~/components/map/MapCityTable.vue'
import MapPointPanel from '~/components/map/MapPointPanel.vue'
import MapTimeSlider from '~/components/map/MapTimeSlider.vue'
import { useSettingsStore } from '~/stores/settings'
import { ApiFailure } from '~/utils/api'
import { cityValues, mapTimes } from '~/utils/map'
import { expectNoAxeViolations } from '../../axe'
import { forecastFixture, krakow } from '../../forecast-fixture'
import { MAP_START, mapFixture, markerName } from '../../map-fixture'

const HOUR_MS = 3_600_000
const nb = (text: string) => text.replaceAll('\u00a0', ' ')
const { cities } = mapFixture()
const times = mapTimes(cities, MAP_START)

afterEach(async () => {
  document.body.innerHTML = ''
  useSettingsStore().temperatureUnit = 'c'
  await useNuxtApp().$i18n.setLocale('en')
})

describe('CityMarker', () => {
  const [warsaw, krakow, torun] = cityValues(cities, MAP_START + HOUR_MS)

  it('names the city, its weather and the hour, and reports a click', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await mountSuspended(CityMarker, {
      props: { city: krakow!, time: '2026-12-23T16:00' },
      attachTo: document.body
    })
    const button = wrapper.get('button')
    expect(markerName(button.element)).toBe('3° Kraków 0,2 mm opadu, 16:00')
    await button.trigger('click')
    expect(wrapper.emitted('select')).toEqual([[3094802]])
    await expectNoAxeViolations(document.body, { isolated: true })
  })

  it('colours by temperature, in the unit of the visitor, and hides no rain', async () => {
    useSettingsStore().temperatureUnit = 'f'
    const dry = { ...warsaw!, hour: { temperature: -1.1, precipitation: 0 } }
    const wrapper = await mountSuspended(CityMarker, {
      props: { city: dry, time: '2026-12-23T16:00' }
    })
    const [degrees, , rain] = wrapper.findAll('button > span')
    expect(degrees!.text()).toBe('30°')
    expect(degrees!.classes()).toContain('bg-accent')
    // Out of sight, but still holding its room.
    expect(rain!.classes()).toContain('invisible')
    expect(markerName(wrapper.get('button').element)).toBe('30° Warszawa no precipitation, 16:00')
  })

  it('has no rain where it would say 0 mm', async () => {
    const drizzle = (precipitation: number) =>
      mountSuspended(CityMarker, {
        props: {
          city: { ...warsaw!, hour: { temperature: 3, precipitation } },
          time: '2026-12-23T16:00'
        }
      })
    const none = await drizzle(0.04)
    expect(none.findAll('button > span')[2]!.classes()).toContain('invisible')
    expect(markerName(none.get('button').element)).toBe('3° Warszawa no precipitation, 16:00')
    const some = await drizzle(0.05)
    expect(some.findAll('button > span')[2]!.classes()).not.toContain('invisible')
    expect(nb(some.findAll('button > span')[2]!.text())).toBe('0.1 mm')
  })

  it('says when a city has no data', async () => {
    const wrapper = await mountSuspended(CityMarker, {
      props: { city: torun!, time: '2026-12-23T16:00' }
    })
    expect(markerName(wrapper.get('button').element)).toBe('— Toruń no data')
  })
})

describe('MapTimeSlider', () => {
  it('offers the hours of the data and says which one is chosen', async () => {
    const wrapper = await mountSuspended(MapTimeSlider, {
      props: { times, playing: false, modelValue: 0 },
      attachTo: document.body
    })
    const slider = wrapper.get('input')
    expect(slider.attributes()).toMatchObject({ type: 'range', min: '0', max: '47' })
    expect(wrapper.get('label').attributes('for')).toBe(slider.attributes('id'))
    expect(slider.attributes('aria-valuetext')).toBe('Now, Wednesday 23 December, 15:00')
    await slider.setValue('20')
    expect(wrapper.emitted('update:modelValue')).toEqual([[20]])
    await wrapper.setProps({ modelValue: 20 })
    expect(slider.attributes('aria-valuetext')).toBe('+20 h, Thursday 24 December, 11:00')
    expect(wrapper.text()).toContain('+20 h · Thu 24 11:00')
    await expectNoAxeViolations(document.body, { isolated: true })
  })

  it('has a button that plays and pauses', async () => {
    const wrapper = await mountSuspended(MapTimeSlider, {
      props: { times, playing: false, modelValue: 0 }
    })
    const button = wrapper.get('button')
    expect(button.attributes('aria-label')).toBe('Play the next hours')
    await button.trigger('click')
    expect(wrapper.emitted('toggle')).toHaveLength(1)
    await wrapper.setProps({ playing: true })
    expect(button.attributes('aria-label')).toBe('Pause')
  })
})

describe('MapCityTable', () => {
  it('lists the cities by name with their weather and forecast pages', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    const wrapper = await mountSuspended(MapCityTable, {
      props: { cities: cityValues(cities, MAP_START), time: '2026-12-23T15:00' },
      attachTo: document.body
    })
    expect(wrapper.get('caption').text()).toBe('Miasta: środa, 23 grudnia, 15:00')
    const rows = wrapper.findAll('tbody tr')
    expect(rows.map((row) => nb(row.text()))).toEqual([
      'Kraków2,4 °C0 mm',
      'Toruńbrak danych',
      'Warszawa-1,6 °C0 mm'
    ])
    expect(rows[0]!.get('a').attributes('href')).toBe('/pl/place/3094802-krakow')
    await expectNoAxeViolations(document.body, { isolated: true })
  })
})

describe('MapPointPanel', () => {
  const empty = { slug: '3094802', place: null, forecast: null, failure: null }

  it.each([
    ['loading', { ...empty, status: 'loading' as const }, 'Loading the weather at this place…'],
    [
      'failed',
      { ...empty, status: 'error' as const, failure: new ApiFailure('unavailable') },
      'Picked on the map'
    ],
    ['unknown', { ...empty, status: 'not_found' as const }, 'Place not found'],
    [
      'ready',
      { ...empty, place: krakow, forecast: forecastFixture(), status: 'ready' as const },
      'Kraków'
    ]
  ])('has a heading and no axe violations when %s', async (_, props, heading) => {
    const wrapper = await mountSuspended(MapPointPanel, { props, attachTo: document.body })
    expect(wrapper.get('h2').text()).toBe(heading)
    expect(wrapper.find('[role="alert"]').exists()).toBe(props.status === 'error')
    await expectNoAxeViolations(document.body, { isolated: true })
    wrapper.unmount()
  })

  it('gives the time of older data instead of "now"', async () => {
    const forecast = forecastFixture()
    const wrapper = await mountSuspended(MapPointPanel, {
      props: { ...empty, place: krakow, forecast, status: 'ready' }
    })
    const spoken = () => wrapper.get('[role="status"]').text().replaceAll('\u00a0', ' ')
    expect(spoken()).toMatch(/^Kraków, now: /)
    expect(wrapper.text()).toContain('Now, data from')
    await wrapper.setProps({ forecast: forecastFixture((f) => (f.meta.stale = true)) })
    expect(spoken()).toMatch(/^Kraków, data from .*\d{2}:\d{2}: /)
    expect(wrapper.text()).not.toContain('Now, data from')
    expect(wrapper.text()).toContain('Data from')
    wrapper.unmount()
  })

  it('says the weather in words beside its icon', async () => {
    const wrapper = await mountSuspended(MapPointPanel, {
      props: { ...empty, place: krakow, forecast: forecastFixture(), status: 'ready' }
    })
    const seen = wrapper.findAll('p:not(.sr-only)').map((p) => p.text().replaceAll('\u00a0', ' '))
    expect(seen).toContain('Partly cloudy, wind 24 km/h from the west')
    wrapper.unmount()
  })
})
