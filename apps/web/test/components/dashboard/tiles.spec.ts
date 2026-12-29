import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import type { DashboardTile as Tile, SavedPlace, TileKind, TileSize } from '@weatherhub/shared'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { useNuxtApp } from '#imports'
import DashboardTile from '~/components/dashboard/DashboardTile.vue'
import { clearSharedForecasts } from '~/composables/useForecast'
import { clearAskedNames } from '~/composables/usePlaceName'
import {
  type PlaceWarnings,
  RIVER_WARNINGS_LOADING,
  type RiverWarnings,
  WARNINGS_LOADING
} from '~/composables/usePlaceWarnings'
import { useDashboardStore } from '~/stores/dashboard'
import { usePlacesStore } from '~/stores/places'
import { useSettingsStore } from '~/stores/settings'
import { apiError } from '../../account-fixture'
import { airFixture } from '../../air-fixture'
import { expectNoAxeViolations } from '../../axe'
import { archiveFixture } from '../../climate-archive-fixture'
import { climateFixture } from '../../climate-fixture'
import { placeFixture } from '../../dashboard-fixture'
import { forecastFixture } from '../../forecast-fixture'
import { PLANNER_NOW, badTomorrow, plannerAir, plannerForecast } from '../../planner-fixture'
import { gaugeFixture, nearestGaugeFixture } from '../../rivers-fixture'
import { KRAKOW_COUNTY, riseFixture, warningFixture } from '../../warnings-fixture'

const FORECAST_NOW = Date.parse('2026-12-17T14:06:00Z')
const CLIMATE_NOW = Date.parse('2026-12-20T14:05:00Z')

const KRAKOW: SavedPlace = {
  ...placeFixture(3094802, { pl: 'Kraków', en: 'Kraków' }),
  latitude: 50.06143,
  longitude: 19.93658
}
const OSLO: SavedPlace = {
  ...placeFixture(3143244, { pl: 'Oslo', en: 'Oslo' }),
  country: 'Norway',
  latitude: 59.91273,
  longitude: 10.74609
}

let answers: Record<string, () => unknown>
let asked: string[]
for (const path of ['forecast', 'climate', 'air', 'rivers/nearest', 'climate/archive/3094802'])
  registerEndpoint(`/api/${path}`, () => {
    asked.push(path)
    return answers[path]!()
  })
for (const { id } of [KRAKOW, OSLO])
  registerEndpoint(`/api/places/${id}`, () => {
    asked.push('name')
    return { id, name: 'Learnt' }
  })

type Imgw = { warnings?: Partial<PlaceWarnings>; rivers?: Partial<RiverWarnings> }
const retryImgw = vi.fn()

async function show(kind: TileKind, size: TileSize = 'small', place = KRAKOW, imgw: Imgw = {}) {
  const tile: Tile = { kind, size, place }
  const board = {
    at: () => ({ ...WARNINGS_LOADING, ...imgw.warnings }),
    riversAt: () => ({ ...RIVER_WARNINGS_LOADING, ...imgw.rivers }),
    retry: retryImgw
  }
  const list = defineComponent(() => () => h('ul', h(DashboardTile, { tile, imgw: board })))
  const wrapper = await mountSuspended(list, { attachTo: document.body })
  const text = () => wrapper.text().replaceAll('\u00a0', ' ').replaceAll('−', '-')
  const ready = () =>
    vi.waitFor(() => expect(wrapper.find('[aria-busy="true"]').exists()).toBe(false))
  return { wrapper, text, ready }
}

const at = (now: number) => vi.setSystemTime(now)
const HOUR = 3_600_000

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: FORECAST_NOW })
  asked = []
  retryImgw.mockClear()
  clearSharedForecasts()
  clearAskedNames()
  useDashboardStore().clear()
  usePlacesStore().clear()
  answers = {
    forecast: () => forecastFixture(),
    climate: () => climateFixture(),
    air: () => airFixture({}, Date.now()),
    'rivers/nearest': () => nearestGaugeFixture(gaugeFixture({}, Date.now()), { now: Date.now() }),
    'climate/archive/3094802': () => archiveFixture()
  }
})
afterEach(async () => {
  vi.useRealTimers()
  document.body.innerHTML = ''
  useSettingsStore().temperatureUnit = 'c'
  await useNuxtApp().$i18n.setLocale('en')
})

describe('every tile', () => {
  const KINDS: [TileKind, number][] = [
    ['now', FORECAST_NOW],
    ['hours', FORECAST_NOW],
    ['days', FORECAST_NOW],
    ['planner', FORECAST_NOW],
    ['normal', CLIMATE_NOW],
    ['air', FORECAST_NOW],
    ['warnings', FORECAST_NOW],
    ['river', FORECAST_NOW],
    ['climate', FORECAST_NOW]
  ]
  const ready: Imgw = {
    warnings: { status: 'ready', county: KRAKOW_COUNTY, warnings: [warningFixture()] },
    rivers: { status: 'ready', voivodeship: '12', warnings: [riseFixture()] }
  }

  it.each(
    KINDS.flatMap(([kind, now]) => [[kind, 'small', now] as const, [kind, 'wide', now] as const])
  )('%s (%s) is labelled, has its data and no accessibility faults', async (kind, size, now) => {
    at(now)
    const tile = await show(kind, size, KRAKOW, ready)
    expect(tile.wrapper.get('h2').text()).toContain('Kraków')
    await tile.ready()
    expect(tile.text()).not.toMatch(/undefined|NaN|null|dashboard\./)
    expect(tile.text()).not.toContain('Loading')
    expect(tile.wrapper.get('li').classes('tile-wide')).toBe(size === 'wide')
    await expectNoAxeViolations(document.body, { isolated: true })
    tile.wrapper.unmount()
  })

  it('leads to the page of its place, the archive to the climate there, the planner to it', async () => {
    const now = await show('now')
    expect(now.wrapper.get('h2 a').attributes('href')).toBe('/en/place/3094802-krakow')
    now.wrapper.unmount()
    const climate = await show('climate')
    expect(climate.wrapper.get('h2 a').attributes('href')).toBe('/en/place/3094802-krakow/climate')
    climate.wrapper.unmount()
    const planner = await show('planner')
    expect(planner.wrapper.get('h2 a').attributes('href')).toBe('/en/place/3094802-krakow/planner')
    planner.wrapper.unmount()
  })

  it('fails on its own, says why and asks again, with focus staying in the tile', async () => {
    const down = vi.fn(() => apiError(503, 'upstream_unavailable'))
    answers.air = down
    const tile = await show('air')
    await vi.waitFor(() => expect(tile.text()).toContain('is not responding right now'))
    answers.air = () => airFixture({}, Date.now())
    await tile.wrapper.get('button').trigger('click')
    expect(tile.wrapper.element.contains(document.activeElement)).toBe(true)
    await vi.waitFor(() => expect(tile.text()).toContain('European index: 35'))
    expect(tile.wrapper.find('button').exists()).toBe(false)
    tile.wrapper.unmount()
  })

  it('keeps the focus on a button that stays, and in the tile when it goes by itself', async () => {
    answers.air = () => apiError(503, 'upstream_unavailable')
    const tile = await show('air')
    await vi.waitFor(() => expect(tile.wrapper.find('button').exists()).toBe(true))
    const button = tile.wrapper.get('button').element
    button.focus()
    answers.air = () => airFixture({}, Date.now())
    at(FORECAST_NOW + 2 * 60_000)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(tile.text()).toContain('European index: 35'))
    expect(document.activeElement).not.toBe(document.body)
    expect(tile.wrapper.element.contains(document.activeElement)).toBe(true)
    tile.wrapper.unmount()

    const failed = await show('warnings', 'small', KRAKOW, { warnings: { status: 'error' } })
    const again = failed.wrapper.get('button')
    again.element.focus()
    await again.trigger('click')
    expect(document.activeElement).toBe(again.element)
    failed.wrapper.unmount()
  })

  it('asks for a missing name only after its data, and not at all without them', async () => {
    const nameless = { ...KRAKOW, names: { pl: 'Kraków' } }
    useDashboardStore().add({ kind: 'now', size: 'small', place: nameless })
    const tile = await show('now', 'small', nameless)
    await vi.waitFor(() => expect(asked).toEqual(['forecast', 'name']))
    tile.wrapper.unmount()

    asked = []
    answers.air = () => apiError(503, 'upstream_unavailable')
    const failed = await show('air', 'small', { ...OSLO, names: { pl: 'Oslo' } })
    await vi.waitFor(() => expect(failed.wrapper.find('button').exists()).toBe(true))
    expect(asked).not.toContain('name')
    failed.wrapper.unmount()
  })
})

describe('now', () => {
  it('shows the temperature, the weather and how it feels', async () => {
    const tile = await show('now')
    await tile.ready()
    expect(tile.text()).toContain('6.8 °C')
    expect(tile.text()).toContain('Partly cloudy')
    expect(tile.text()).toMatch(/Feels like 3\.9 °C · wind 24 km\/h/)
    expect(tile.wrapper.find('dl').exists()).toBe(false)
    tile.wrapper.unmount()
  })

  it('has its details in the wide one, in Polish and in the chosen units', async () => {
    await useNuxtApp().$i18n.setLocale('pl')
    useSettingsStore().temperatureUnit = 'f'
    const tile = await show('now', 'wide')
    await tile.ready()
    expect(tile.wrapper.findAll('dt').map((dt) => dt.text())).toEqual([
      'Odczuwalna',
      'Wiatr',
      'Opad',
      'Wilgotność'
    ])
    expect(tile.text()).toContain('39 °F')
    expect(tile.text()).toContain('Dane z: 15:05')
    tile.wrapper.unmount()
  })

  it('says how old the data are when there are no newer ones', async () => {
    answers.forecast = () => forecastFixture((forecast) => (forecast.meta.stale = true))
    const tile = await show('now', 'wide')
    await tile.ready()
    expect(tile.text()).toContain('Data from: 15:05. Newer data could not be fetched now.')
    expect(tile.text().match(/Data from/g)).toHaveLength(1)
    tile.wrapper.unmount()
  })
})

describe('48 hours', () => {
  it('shows four hours ahead of the current one', async () => {
    // An hour and a half after the forecast was fetched: 16:36 in Kraków.
    at(FORECAST_NOW + 90 * 60_000)
    const tile = await show('hours')
    await tile.ready()
    const cells = tile.wrapper.findAll('li li .sr-only').map((cell) => cell.text())
    expect(cells.map((cell) => cell.slice(0, 5))).toEqual(['17:00', '20:00', '23:00', '02:00'])
    expect(tile.text()).toMatch(/Over 48 hours from 5 °C to 9 °C, precipitation 0 mm/)
    tile.wrapper.unmount()
  })

  it('moves on with the hour on a page left open', async () => {
    const tile = await show('hours')
    await tile.ready()
    const first = () => tile.wrapper.get('li li .sr-only').text().slice(0, 5)
    expect(first()).toBe('16:00')
    at(FORECAST_NOW + HOUR)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(first()).toBe('17:00'))
    tile.wrapper.unmount()
  })

  it('has a sentence and a picture hidden from screen readers in the wide one', async () => {
    const tile = await show('hours', 'wide')
    await tile.ready()
    expect(tile.text()).toMatch(/From 5 °C \(.+\) to 9 °C/)
    const picture = tile.wrapper.get('svg[preserveAspectRatio]')
    expect(picture.element.closest('[aria-hidden="true"]')).not.toBeNull()
    expect(picture.get('path').attributes('d')).toMatch(/^M1 100L/)
    tile.wrapper.unmount()
  })

  it('says so when the model gave no hours', async () => {
    answers.forecast = () => forecastFixture((forecast) => (forecast.hourly = []))
    for (const size of ['small', 'wide'] as const) {
      clearSharedForecasts()
      const tile = await show('hours', size)
      await vi.waitFor(() => expect(tile.text()).toContain('The model gave no hourly forecast.'))
      tile.wrapper.unmount()
    }
  })
})

describe('a few days', () => {
  it('has four days, seven in the wide one, from today at the place', async () => {
    // Past midnight in Kraków, with a forecast from the day before.
    at(Date.parse('2026-12-17T23:30:00Z'))
    for (const [size, count] of [
      ['small', 4],
      ['wide', 7]
    ] as const) {
      const tile = await show('days', size)
      await tile.ready()
      const days = tile.wrapper.findAll('li li .sr-only').map((day) => day.text())
      expect(days).toHaveLength(count)
      expect(days[0]).toMatch(/^Today: /)
      expect(tile.wrapper.findAll('li li')[1]!.text()).toContain('Sat')
      tile.wrapper.unmount()
    }
  })
})

describe('the planner', () => {
  const lines = (tile: Awaited<ReturnType<typeof show>>) =>
    tile.wrapper.findAll('li li').map((line) => line.text().replaceAll('\u00a0', ' '))
  beforeEach(async () => {
    at(PLANNER_NOW.getTime())
    answers.forecast = () => plannerForecast()
    answers.air = () => plannerAir()
    await useNuxtApp().$i18n.setLocale('pl')
  })

  it('has the best hours of today for three activities, and for all in the wide one', async () => {
    const small = await show('planner')
    await small.ready()
    expect(small.text()).toContain('dziś, wt. 13 kwietnia')
    const three = ['Bieganie17:00–20:00', 'Rowermoże być 15:00–23:00', 'Spacer17:00–19:00']
    expect(lines(small)).toEqual(three)
    small.wrapper.unmount()
    const wide = await show('planner', 'wide')
    await wide.ready()
    expect(lines(wide)).toEqual([
      ...three,
      'Praniemoże być 15:00–20:00',
      'Grillmoże być 17:00–22:00'
    ])
    expect(wide.text()).not.toContain('smogu')
    wide.wrapper.unmount()
  })

  it('goes over to tomorrow at 18:00 on a page left open', async () => {
    answers.forecast = () => plannerForecast(badTomorrow)
    const tile = await show('planner')
    await tile.ready()
    expect(lines(tile)[0]).toBe('Bieganie17:00–20:00')
    at(Date.parse('2027-04-13T16:00:00Z'))
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(tile.text()).toContain('jutro, śr. 14 kwietnia'))
    expect(lines(tile)).toEqual(['Bieganielepiej nie', 'Rowerlepiej nie', 'Spacerlepiej nie'])
    tile.wrapper.unmount()
  })

  it('waits for the smog, and goes without it when there is none', async () => {
    let answer!: (air: unknown) => void
    answers.air = () => new Promise((resolve) => (answer = resolve))
    const tile = await show('planner')
    await vi.waitFor(() => expect(asked).toContain('air'))
    // Beside a tile that has the same forecast already.
    const days = await show('days')
    await days.ready()
    expect(lines(tile)).toEqual([])
    expect(tile.wrapper.find('[aria-busy="true"]').exists()).toBe(true)
    answer(apiError(503, 'upstream_unavailable'))
    await tile.ready()
    days.wrapper.unmount()
    expect(tile.text()).toContain('Nie mamy teraz prognozy smogu.')
    expect(lines(tile)).toHaveLength(3)
    tile.wrapper.unmount()
  })

  it('says when some of its hours have no smog forecast', async () => {
    answers.air = () => {
      const air = plannerAir()
      return { ...air, hours: air.hours.slice(0, 4) }
    }
    const tile = await show('planner')
    await tile.ready()
    expect(tile.text()).toContain('Dla części godzin nie mamy prognozy smogu.')
    tile.wrapper.unmount()
  })

  it('says so when the forecast failed, is old, or is over', async () => {
    answers.forecast = () => apiError(503, 'upstream_unavailable')
    const failed = await show('planner')
    await vi.waitFor(() => expect(failed.text()).toContain('nie odpowiada'))
    failed.wrapper.unmount()

    answers.forecast = () => plannerForecast((forecast) => (forecast.meta.stale = true))
    const old = await show('planner')
    await old.ready()
    expect(old.text()).toContain('Dane z: 14:10. Nowszych nie udało się teraz pobrać.')
    old.wrapper.unmount()

    clearSharedForecasts()
    answers.forecast = () => forecastFixture()
    const over = await show('planner')
    await vi.waitFor(() => expect(over.text()).toContain('Ta prognoza już się skończyła.'))
    answers.forecast = () => plannerForecast()
    expect(over.wrapper.get('button').text()).toBe('Pobierz nowszą')
    await over.wrapper.get('button').trigger('click')
    await vi.waitFor(() => expect(lines(over)).toHaveLength(3))
    over.wrapper.unmount()
  })
})

describe('against the normal', () => {
  beforeEach(() => at(CLIMATE_NOW))

  it('compares the high of today; the wide one has six days more', async () => {
    const small = await show('normal')
    await small.ready()
    expect(small.text()).toMatch(/Today up to -?[\d.]+ °C, usually -?[\d.]+ °C\./)
    expect(small.wrapper.findAll('li li')).toHaveLength(0)
    small.wrapper.unmount()
    const wide = await show('normal', 'wide')
    await wide.ready()
    expect(wide.wrapper.findAll('li li')).toHaveLength(6)
    wide.wrapper.unmount()
  })

  it('says when the normals are being prepared, or will be', async () => {
    answers.climate = () => ({ ...climateFixture(), normals: { status: 'preparing' } })
    const preparing = await show('normal')
    await vi.waitFor(() => expect(preparing.text()).toContain('Preparing the normal'))
    expect(preparing.wrapper.find('button').exists()).toBe(false)
    preparing.wrapper.unmount()

    answers.climate = () => ({
      ...climateFixture(),
      normals: { status: 'unavailable', retryAt: '2026-12-20T16:00:00.000Z' }
    })
    const later = await show('normal', 'small', { ...OSLO, id: 2 })
    await vi.waitFor(() => expect(later.text()).toMatch(/will be available after \d\d:\d\d\./))
    later.wrapper.unmount()
  })
})

describe('air', () => {
  it('has dust, and the other pollutants and the station in the wide one', async () => {
    const small = await show('air')
    await small.ready()
    expect(small.wrapper.findAll('dt')).toHaveLength(2)
    expect(small.text()).not.toContain('Measured nearby')
    small.wrapper.unmount()
    const wide = await show('air', 'wide')
    await wide.ready()
    expect(wide.wrapper.findAll('dt')).toHaveLength(4)
    expect(wide.text()).toContain('Mielec, ul. Biernackiego, 1.8 km away')
    wide.wrapper.unmount()
  })

  it('says how old the data are when there are no newer ones, wherever the place is', async () => {
    answers.air = () => airFixture({ station: null }, Date.now())
    const tile = await show('air', 'small', OSLO)
    await tile.ready()
    expect(tile.text()).not.toContain('newer')
    answers.air = () => apiError(503, 'upstream_unavailable')
    at(FORECAST_NOW + HOUR / 2)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() => expect(tile.text()).toContain('for newer data just now.'))
    at(FORECAST_NOW + 2 * HOUR)
    document.dispatchEvent(new Event('visibilitychange'))
    await vi.waitFor(() =>
      expect(tile.text()).toContain('As of 2 hours ago. Newer data could not be fetched now.')
    )
    tile.wrapper.unmount()
  })

  it('keeps the station when the model has nothing', async () => {
    answers.air = () => airFixture({ model: null }, Date.now())
    const tile = await show('air', 'wide')
    await tile.ready()
    expect(tile.text()).toContain('The air quality forecast could not be loaded.')
    expect(tile.text()).toContain('Measured nearby')
    tile.wrapper.unmount()
  })
})

describe('warnings', () => {
  const known = { status: 'ready', county: KRAKOW_COUNTY, now: FORECAST_NOW } as const
  const warning = (id: string) => warningFixture({ id }, FORECAST_NOW)

  it('shows two and counts the rest; IMGW’s own words in the wide one', async () => {
    const warnings = ['a', 'b', 'c'].map(warning)
    const small = await show('warnings', 'small', KRAKOW, { warnings: { ...known, warnings } })
    expect(small.text().match(/Level 2 warning: Strong wind/g)).toHaveLength(2)
    expect(small.text()).toContain('More warnings: 1.')
    expect(small.text()).toContain('city of Kraków')
    expect(small.text()).not.toContain('Prognozuje się')
    small.wrapper.unmount()
    const wide = await show('warnings', 'wide', KRAKOW, { warnings: { ...known, warnings } })
    expect(wide.wrapper.findAll('p[lang="pl"]')).toHaveLength(1)
    wide.wrapper.unmount()
  })

  it('says there are none only when that is known', async () => {
    const none = await show('warnings', 'small', KRAKOW, { warnings: known })
    expect(none.text()).toContain('No weather warnings from IMGW.')
    none.wrapper.unmount()

    const staleSince = new Date(FORECAST_NOW - 3 * HOUR).toISOString()
    const old = await show('warnings', 'small', KRAKOW, { warnings: { ...known, staleSince } })
    expect(old.text()).toContain('No weather warnings from IMGW (city of Kraków), data from 12:06.')
    expect(old.text().match(/city of Kraków/g)).toHaveLength(1)
    old.wrapper.unmount()

    const partial = { ...known, complete: false }
    const doubt = await show('warnings', 'small', KRAKOW, { warnings: partial })
    expect(doubt.text()).not.toContain('No weather warnings')
    expect(doubt.text()).toContain('one may be missing here')
    doubt.wrapper.unmount()

    const failed = await show('warnings', 'small', KRAKOW, { warnings: { status: 'error' } })
    expect(failed.text()).not.toContain('No weather warnings')
    expect(failed.text()).toContain('could not be checked')
    await failed.wrapper.get('button').trigger('click')
    expect(retryImgw).toHaveBeenCalledOnce()
    failed.wrapper.unmount()
  })

  it('still shows one in force after newer ones could not be had', async () => {
    const tile = await show('warnings', 'small', KRAKOW, {
      warnings: { ...known, status: 'error', warnings: [warning('a')] }
    })
    expect(tile.text()).toContain('Strong wind')
    tile.wrapper.unmount()
  })

  it('are only for Poland', async () => {
    const tile = await show('warnings', 'small', OSLO, { warnings: { status: 'off' } })
    expect(tile.text()).toContain('only for places in Poland')
    expect(tile.wrapper.find('button').exists()).toBe(false)
    tile.wrapper.unmount()
  })
})

describe('river', () => {
  it('has the level and its change; the marks and warnings in the wide one', async () => {
    const small = await show('river')
    await small.ready()
    expect(small.text()).toContain('Wisłoka')
    expect(small.text()).toContain('232 cm')
    expect(small.text()).toContain('18 cm lower than a day ago')
    expect(small.text()).not.toContain('below the warning level')
    small.wrapper.unmount()

    const rivers = { status: 'ready', voivodeship: '12', now: FORECAST_NOW } as const
    const wide = await show('river', 'wide', KRAKOW, { rivers })
    await wide.ready()
    expect(wide.text()).toContain('below the warning level')
    expect(wide.text()).toContain('480 cm')
    expect(wide.text()).toMatch(/No river warnings from IMGW \(.+\)\./)
    expect(wide.text()).toContain('Measured:')
    wide.wrapper.unmount()
  })

  it('says as of when there are no warnings about rivers', async () => {
    const staleSince = new Date(FORECAST_NOW - 3 * HOUR).toISOString()
    const rivers = { status: 'ready', voivodeship: '12', now: FORECAST_NOW, staleSince } as const
    const tile = await show('river', 'wide', KRAKOW, { rivers })
    await tile.ready()
    expect(tile.text()).toMatch(/No river warnings from IMGW \(.+\), data from 12:06\./)
    tile.wrapper.unmount()

    // Old and with a part missing: both are said.
    const partial = await show('river', 'wide', KRAKOW, { rivers: { ...rivers, complete: false } })
    await partial.ready()
    expect(partial.text()).toContain('Not all of IMGW’s river warnings could be read')
    expect(partial.text()).toContain('12:06')
    partial.wrapper.unmount()
  })

  it.each([
    ['fails', () => apiError(503, 'source_unavailable'), 'is not responding'],
    ['has none nearby', () => nearestGaugeFixture(null, { now: Date.now() }), 'Within 20 km']
  ])('still has the warnings in the wide one when the gauge %s', async (_, answer, said) => {
    answers['rivers/nearest'] = answer
    const rise = riseFixture({}, FORECAST_NOW)
    const known = { status: 'ready', voivodeship: '12', now: FORECAST_NOW } as const
    const tile = await show('river', 'wide', KRAKOW, { rivers: { ...known, warnings: [rise] } })
    await vi.waitFor(() => expect(tile.text()).toContain(said))
    expect(tile.text()).toContain('Level 1 warning')
    tile.wrapper.unmount()
  })

  it('does not say at first that a place in Poland is not there', async () => {
    let answer = (_: unknown) => {}
    answers['rivers/nearest'] = () => new Promise((resolve) => (answer = resolve))
    const nameless = { ...KRAKOW, names: { pl: 'Kraków' } }
    useDashboardStore().add({ kind: 'river', size: 'small', place: nameless })
    const tile = await show('river', 'small', nameless)
    expect(tile.wrapper.find('[aria-busy="true"]').exists()).toBe(true)
    await vi.waitFor(() => expect(asked).toEqual(['rivers/nearest']))
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(asked).not.toContain('name')
    answer(nearestGaugeFixture(gaugeFixture({}, Date.now()), { now: Date.now() }))
    await vi.waitFor(() => expect(asked).toContain('name'))
    tile.wrapper.unmount()
  })

  it('says a high water also in the small one', async () => {
    const reading = {
      ...gaugeFixture({}, Date.now()).reading!,
      level: 700,
      state: 'alarm' as const
    }
    answers['rivers/nearest'] = () =>
      nearestGaugeFixture(gaugeFixture({ reading }, Date.now()), { now: Date.now() })
    const tile = await show('river')
    await tile.ready()
    expect(tile.text()).toContain('alarm level reached')
    tile.wrapper.unmount()
  })

  it('says why there is nothing: no gauge, no reading, not in Poland', async () => {
    answers['rivers/nearest'] = () => nearestGaugeFixture(null, { now: Date.now() })
    const none = await show('river')
    await vi.waitFor(() => expect(none.text()).toContain('Within 20 km there is no gauge'))
    none.wrapper.unmount()

    answers['rivers/nearest'] = () =>
      nearestGaugeFixture(gaugeFixture({ reading: null }), { now: Date.now() })
    const silent = await show('river')
    await vi.waitFor(() => expect(silent.text()).toContain('no current measurement'))
    silent.wrapper.unmount()

    asked = []
    const abroad = await show('river', 'wide', OSLO, { rivers: { status: 'off' } })
    expect(abroad.text()).toContain('only for places in Poland')
    expect(asked).toEqual([])
    abroad.wrapper.unmount()
  })
})

describe('climate since 1940', () => {
  it('says how much warmer it is; the trend with a picture in the wide one', async () => {
    const small = await show('climate')
    await small.ready()
    expect(small.text()).toMatch(/\+[\d.]+ °C/)
    expect(small.wrapper.find('svg').exists()).toBe(false)
    small.wrapper.unmount()
    const wide = await show('climate', 'wide')
    await wide.ready()
    expect(wide.text()).toContain('Trend since 1940')
    expect(wide.wrapper.findAll('svg path')).toHaveLength(2)
    wide.wrapper.unmount()
  })

  it('is only for the cities of the map, and says when it is being made', async () => {
    const other = await show('climate', 'small', OSLO)
    expect(other.text()).toContain('21 cities of the map')
    expect(asked).toEqual([])
    other.wrapper.unmount()

    answers['climate/archive/3094802'] = () => ({ status: 'pending', years: 12, of: 86 })
    const pending = await show('climate')
    await vi.waitFor(() => expect(pending.text()).toMatch(/12.+86/))
    pending.wrapper.unmount()
  })
})
