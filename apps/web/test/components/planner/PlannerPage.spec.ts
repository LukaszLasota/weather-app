import { mountSuspended, registerEndpoint } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useNuxtApp, useRouter } from '#imports'
import App from '~/app.vue'
import { LAST_PLACE_KEY, usePlacesStore } from '~/stores/places'
import { useSettingsStore } from '~/stores/settings'
import { krakow } from '../../forecast-fixture'
import { PLANNER_NOW, badTomorrow, plannerAir, plannerForecast } from '../../planner-fixture'
import { expectNoAxeViolations } from '../../axe'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const down = () => json({ statusCode: 503, error: 'source_unavailable', message: 'x' }, 503)

const TOKYO = {
  ...krakow,
  id: 1850144,
  name: 'Tokyo',
  latitude: 35.6895,
  longitude: 139.69171,
  country: 'Japan',
  countryCode: 'JP'
}

let place: () => Response
let forecast: () => Response
let air: () => Response | Promise<Response>

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: PLANNER_NOW })
  place = () => json(krakow)
  forecast = () => json(plannerForecast())
  air = () => json(plannerAir())
  registerEndpoint('/api/places/3094802', () => place())
  registerEndpoint('/api/places/1850144', () => json(TOKYO))
  registerEndpoint('/api/forecast', () => forecast())
  registerEndpoint('/api/air', () => air())
})
afterEach(async () => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  localStorage.removeItem(LAST_PLACE_KEY)
  // As from another tab, so the store takes it.
  window.dispatchEvent(new StorageEvent('storage', { key: LAST_PLACE_KEY, newValue: null }))
  useSettingsStore().temperatureUnit = 'c'
  useSettingsStore().windUnit = 'kmh'
  document.body.innerHTML = ''
  await useNuxtApp().$i18n.setLocale('en')
})

/** On a desktop the hours of an activity stand beside the list, on a phone under its row. */
function onScreen(desktop: boolean) {
  const real = window.matchMedia.bind(window)
  vi.spyOn(window, 'matchMedia').mockImplementation((query) =>
    query === '(min-width: 64rem)'
      ? new Proxy(real(query), {
          get(target, key) {
            if (key === 'matches') return desktop
            const value: unknown = Reflect.get(target, key, target)
            return typeof value === 'function' ? value.bind(target) : value
          }
        })
      : real(query)
  )
}

type Wrapper = Awaited<ReturnType<typeof mountSuspended>>
const main = (wrapper: Wrapper) =>
  wrapper.get('main').text().replaceAll('\u00a0', ' ').replace(/\s+/g, ' ')
const activities = (wrapper: Wrapper) =>
  wrapper.findAll('main ul button').map((one) => one.text().replace(/\s+/g, ' '))
/** The hours of an activity; the limits of the ratings are a table too. */
const hours = (wrapper: Wrapper) =>
  wrapper.findAll('main table').filter((table) => !table.element.closest('details'))
const rows = (wrapper: Wrapper) =>
  hours(wrapper)[0]!
    .findAll('tbody tr')
    .map((row) => row.findAll('th, td').map((cell) => cell.text().replace(/\s+/g, ' ')))

async function open(route = '/pl/place/3094802-krakow/planner', rated = true) {
  await useNuxtApp().$i18n.setLocale(route.startsWith('/pl') ? 'pl' : 'en')
  const wrapper = await mountSuspended(App, { route, attachTo: document.body })
  if (rated) await vi.waitFor(() => expect(hours(wrapper)).toHaveLength(1))
  return wrapper
}
/** On a page left open, seen again at that time. */
function later(time: string) {
  vi.setSystemTime(time)
  document.dispatchEvent(new Event('visibilitychange'))
}
const pickDay = (wrapper: Wrapper, name: string) =>
  wrapper
    .findAll('label')
    .find((label) => label.text().startsWith(name))!
    .get('input')
    .setValue(true)

describe('the planner of a place', () => {
  it('starts with today: the best hours of each activity, one of them hour by hour', async () => {
    const wrapper = await open()
    expect(wrapper.get('h1').text()).toBe('Planer: Kraków')
    await vi.waitFor(() => expect(document.title).toBe('Planer: Kraków · WeatherHub'))
    expect(wrapper.get('main a[href="/pl/place/3094802-krakow"]').text()).toContain(
      'Prognoza: Kraków'
    )
    expect(wrapper.findAll('label').map((label) => label.text())).toEqual([
      'Dziśwt. 13 kwietnia, od 14:00',
      'Jutrośr. 14 kwietnia',
      'Pojutrzeczw. 15 kwietnia, do 14:00'
    ])
    expect(wrapper.findAll('input[type="radio"]')[0]!.element).toMatchObject({ checked: true })
    expect(activities(wrapper).map((one) => one.replace(/6 9 12 15 18 21|691215\d+/, '|'))).toEqual(
      [
        expect.stringMatching(
          /^Bieganie ?najlepiej 17:00–20:00.*Może być 14:00–17:00: wiatr, może padać\.$/
        ),
        expect.stringMatching(
          /^Rower ?może być 15:00–23:00.*Chłodno, wiatr, ciemno, może padać\.$/
        ),
        expect.stringMatching(/^Spacer ?najlepiej 17:00–19:00/),
        expect.stringMatching(/^Pranie na dworze ?może być 15:00–20:00/),
        expect.stringMatching(/^Grill ?może być 17:00–22:00.*Chłodno, wiatr\.$/)
      ]
    )
    expect(rows(wrapper)[0]).toEqual(['14:00', 'może byćmoże padać, wiatr', '8', '45', '55'])
    expect(rows(wrapper)[3]).toEqual(['17:00', 'dobrze', '8', '10', '40'])
    expect(rows(wrapper)).toHaveLength(9)
    expect(wrapper.get('main p[role="status"]').text()).toBe('Oceny godzin gotowe.')
    // Nothing to say about the smog, the age or the weather of the day.
    expect(wrapper.findAll('main [role="alert"], main div[role="status"]')).toHaveLength(0)
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('shows the day someone picks', async () => {
    const wrapper = await open()
    await pickDay(wrapper, 'Jutro')
    expect(activities(wrapper)[0]).toMatch(
      /najlepiej 9:00–15:00.*Lepiej nie 16:00–18:00: deszcz\.$/
    )
    expect(activities(wrapper)[3]).toMatch(/najlepiej 11:00–15:00/)
    expect(hours(wrapper)[0]!.get('caption').text()).toBe('Bieganie, jutro, godzina po godzinie')
    expect(rows(wrapper)).toHaveLength(17)
    await pickDay(wrapper, 'Pojutrze')
    expect(rows(wrapper)).toHaveLength(8)
    wrapper.unmount()
  })

  it('opens one activity at a time under its row, and closes it, on a phone', async () => {
    onScreen(false)
    const wrapper = await open()
    const button = (i: number) => wrapper.findAll('main ul button')[i]!
    const states = () =>
      wrapper.findAll('main ul button').map((one) => one.attributes('aria-expanded'))
    expect(states()).toEqual(['true', 'false', 'false', 'false', 'false'])
    // The table closed above it must not take the row out of sight.
    const shown = vi.spyOn(Element.prototype, 'scrollIntoView').mockImplementation(() => {})
    await button(3).trigger('click')
    expect(states()).toEqual(['false', 'false', 'false', 'true', 'false'])
    await vi.waitFor(() => expect(shown.mock.contexts).toEqual([button(3).element]))
    expect(shown).toHaveBeenCalledWith({ block: 'nearest' })
    expect(hours(wrapper)).toHaveLength(1)
    expect(wrapper.get(`#${button(3).attributes('aria-controls')} caption`).text()).toContain(
      'Pranie na dworze, dziś'
    )
    // For the laundry the air counts, not the wind.
    expect(hours(wrapper)[0]!.get('thead').text()).toContain('Wilgotność')
    await button(3).trigger('click')
    expect(states()).toEqual(['false', 'false', 'false', 'false', 'false'])
    expect(button(3).attributes('aria-controls')).toBeUndefined()
    wrapper.unmount()
  })

  it('keeps one activity beside the list on a desktop', async () => {
    onScreen(true)
    const wrapper = await open()
    const buttons = () => wrapper.findAll('main ul button')
    expect(buttons().map((one) => one.attributes('aria-pressed'))).toEqual([
      'true',
      'false',
      'false',
      'false',
      'false'
    ])
    expect(buttons()[0]!.attributes('aria-expanded')).toBeUndefined()
    const card = () => wrapper.get(`section#${buttons()[0]!.attributes('aria-controls')}`)
    expect(card().get('h2').text()).toBe('Bieganie, dziś')
    expect(card().get('p').text()).toBe('najlepiej 17:00–20:00')
    // Pressed again it stays.
    await buttons()[0]!.trigger('click')
    expect(buttons()[0]!.attributes('aria-pressed')).toBe('true')
    await buttons()[4]!.trigger('click')
    expect(wrapper.findAll('main h2').map((one) => one.text())).toContain('Grill, dziś')
    expect(wrapper.findAll('main ul table')).toHaveLength(0)
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
  })

  it('is about tomorrow from 18:00, in the time of the place', async () => {
    vi.setSystemTime('2027-04-13T16:05:00Z')
    const wrapper = await open('/en/place/3094802-krakow/planner')
    expect(hours(wrapper)[0]!.get('caption').text()).toBe('Running, tomorrow, hour by hour')
    expect(wrapper.findAll('label')[0]!.text()).toBe('TodayTue 13 April, from 18:00')
    wrapper.unmount()
  })

  it('stays on the day it began with, for as long as that has hours to come', async () => {
    vi.setSystemTime('2027-04-13T15:50:00Z')
    const wrapper = await open()
    const caption = () => hours(wrapper)[0]!.get('caption').text()
    expect(rows(wrapper)[0]![0]).toBe('17:00')
    later('2027-04-13T16:05:00Z')
    await vi.waitFor(() => expect(rows(wrapper)[0]![0]).toBe('18:00'))
    expect(caption()).toContain('Bieganie, dziś')
    later('2027-04-13T21:05:00Z')
    await vi.waitFor(() => expect(caption()).toContain('Bieganie, jutro'))
    later('2027-04-13T22:05:00Z')
    await vi.waitFor(() => expect(caption()).toContain('Bieganie, dziś'))
    expect(rows(wrapper)).toHaveLength(17)
    wrapper.unmount()
  })

  it('begins anew at another place', async () => {
    const wrapper = await open()
    await pickDay(wrapper, 'Jutro')
    await useRouter().push('/pl/place/1850144-tokyo/planner')
    await vi.waitFor(() => expect(wrapper.get('h1').text()).toBe('Planer: Tokyo'))
    await vi.waitFor(() => expect(hours(wrapper)).toHaveLength(1))
    expect(hours(wrapper)[0]!.get('caption').text()).toContain('Bieganie, dziś')
    wrapper.unmount()
  })

  it('stays as it is while the smog is asked for again', async () => {
    air = down
    const wrapper = await open()
    await wrapper.findAll('main ul button')[4]!.trigger('click')
    const caption = () => hours(wrapper)[0]?.get('caption').text()
    let answer: ((response: Response) => void) | undefined
    air = () => new Promise((resolve) => (answer = resolve))
    later('2027-04-13T12:30:00Z')
    await vi.waitFor(() => expect(answer).toBeTypeOf('function'))
    expect(caption()).toContain('Grill, dziś')
    expect(wrapper.get('main p[role="status"]').text()).toBe('Oceny godzin gotowe.')
    answer!(json(plannerAir()))
    await vi.waitFor(() => expect(main(wrapper)).not.toContain('prognozy smogu.'))
    expect(caption()).toContain('Grill, dziś')
    wrapper.unmount()
  })

  it('waits for the smog, which changes the ratings', async () => {
    let answer!: (response: Response) => void
    air = () => new Promise((resolve) => (answer = resolve))
    const wrapper = await open(undefined, false)
    await vi.waitFor(() => expect(wrapper.get('h1').text()).toBe('Planer: Kraków'))
    await vi.waitFor(() => expect(answer).toBeTypeOf('function'))
    expect(hours(wrapper)).toHaveLength(0)
    expect(wrapper.get('main p[role="status"]').text()).toBe('Oceniamy godziny…')
    answer(json(plannerAir()))
    await vi.waitFor(() => expect(hours(wrapper)).toHaveLength(1))
    await pickDay(wrapper, 'Jutro')
    expect(rows(wrapper)[1]).toEqual(['7:00', 'może byćsmog', '3', '5', '12'])
    wrapper.unmount()
  })

  it('goes by the weather alone without the smog, and says so', async () => {
    air = down
    const wrapper = await open()
    expect(main(wrapper)).toContain('Nie mamy teraz prognozy smogu. Oceniamy samą pogodę.')
    await pickDay(wrapper, 'Jutro')
    expect(rows(wrapper)[1]).toEqual(['7:00', 'dobrze', '3', '5', '12'])
    wrapper.unmount()
  })

  it('takes an answer from before it had the hours of the smog, or with few of them', async () => {
    const { model, station, hours } = plannerAir()
    air = () => json({ model, station })
    const wrapper = await open()
    expect(main(wrapper)).toContain('Nie mamy teraz prognozy smogu.')
    wrapper.unmount()
    air = () => json({ model, station, hours: hours.slice(0, 5) })
    const other = await open()
    await vi.waitFor(() =>
      expect(main(other)).toContain('Dla części godzin nie mamy prognozy smogu.')
    )
    other.unmount()
  })

  it('says which other day is better, when this one is good for nothing', async () => {
    forecast = () => json(plannerForecast(badTomorrow))
    const wrapper = await open()
    expect(main(wrapper)).not.toContain('nie sprzyja')
    await pickDay(wrapper, 'Jutro')
    expect(main(wrapper)).toContain(
      'Tego dnia pogoda nie sprzyja: deszcz, silny wiatr, za wilgotno. Lepiej będzie pojutrze.'
    )
    expect(activities(wrapper)[0]).toMatch(/^Bieganie ?lepiej nie.*Deszcz, silny wiatr\.$/)
    wrapper.unmount()
  })

  it('says how old the forecast is, when there is no newer one', async () => {
    forecast = () =>
      json(
        plannerForecast(({ meta }) =>
          Object.assign(meta, { stale: true, forecastFetchedAt: '2027-04-13T05:40:00.000Z' })
        )
      )
    const wrapper = await open()
    expect(main(wrapper)).toContain('Pokazujemy prognozę z 07:40.')
    wrapper.unmount()
  })

  it('says so when all hours of the forecast are over', async () => {
    // From three days ago: what a browser kept, with nothing newer to be had.
    forecast = () =>
      json(
        plannerForecast(({ hourly }) => {
          for (const hour of hourly)
            hour.time = new Date(Date.parse(`${hour.time}Z`) - 3 * 86_400_000)
              .toISOString()
              .slice(0, 16)
        })
      )
    const wrapper = await open(undefined, false)
    await vi.waitFor(() => expect(main(wrapper)).toContain('Ta prognoza już się skończyła.'))
    expect(wrapper.get('main p[role="status"]').text()).toBe('Ta prognoza już się skończyła.')
    forecast = () => json(plannerForecast())
    await wrapper
      .findAll('main button')
      .find((one) => one.text() === 'Pobierz nowszą')!
      .trigger('click')
    await vi.waitFor(() => expect(hours(wrapper)).toHaveLength(1))
    wrapper.unmount()
  })

  it('has no ratings on a forecast from before it had the values, and says so', async () => {
    forecast = () =>
      json(
        plannerForecast(({ hourly }) => {
          for (const hour of hourly as Partial<(typeof hourly)[number]>[]) {
            delete hour.apparentTemperature
            delete hour.windGusts
          }
        })
      )
    const wrapper = await open()
    expect(activities(wrapper)[0]).toMatch(/^Bieganie ?brak danych/)
    expect(rows(wrapper)[0]).toEqual(['14:00', 'brak danych', '—', '45', '—'])
    wrapper.unmount()
  })

  it('offers another try when the forecast cannot be had', async () => {
    forecast = down
    const wrapper = await open('/en/place/3094802-krakow/planner', false)
    await vi.waitFor(() => expect(wrapper.find('[role="alert"]').exists()).toBe(true))
    expect(wrapper.get('main [role="alert"]').text()).toContain('forecast')
    expect(wrapper.get('h1').text()).toBe('Planner: Kraków')
    forecast = () => json(plannerForecast())
    await wrapper.get('main [role="alert"] button').trigger('click')
    await vi.waitFor(() => expect(hours(wrapper)).toHaveLength(1))
    expect(activities(wrapper)[0]).toMatch(
      /^Running ?best 17:00–20:00.*Fair 14:00–17:00: windy, may be wet\.$/
    )
    wrapper.unmount()
  })

  it('does not know every place', async () => {
    place = () => json({ statusCode: 404, error: 'place_not_found', message: 'x' }, 404)
    const wrapper = await open(undefined, false)
    await vi.waitFor(() => expect(wrapper.get('h1').text()).toBe('Nie znaleziono miejsca'))
    wrapper.unmount()
  })

  it('sends to the warnings of IMGW in Poland only', async () => {
    const wrapper = await open()
    expect(wrapper.get('main a[href="/pl/map?layer=warnings"]').text()).toBe('ostrzeżenia IMGW')
    wrapper.unmount()
    const abroad = await open('/en/place/1850144-tokyo/planner')
    expect(main(abroad)).toContain('This is a hint, not a warning.')
    expect(main(abroad)).not.toContain('IMGW')
    abroad.unmount()
  })

  it('says how it rates, in the units someone chose', async () => {
    const wrapper = await open('/en/place/3094802-krakow/planner')
    const rule = (name: string) =>
      wrapper
        .get('details')
        .findAll('tbody tr')
        .map((row) => row.findAll('th, td').map((cell) => cell.text()))
        .find(([first]) => first?.startsWith(name))
    expect(rule('Feels-like')).toEqual([
      'Feels-like temperature, °C',
      'good: 3 to 18fair: -10 to 26',
      'good: 10 to 27fair: 2 to 33',
      'good: 8 to 27fair: -5 to 32',
      '–does not matter',
      '–does not matter'
    ])
    expect(rule('Temperature')?.slice(4)).toEqual([
      'good: from 12fair: from 5',
      'good: from 15fair: from 8'
    ])
    expect(rule('Chance')?.slice(1, 3)).toEqual([
      'good: up to 30fair: up to 60',
      'good: up to 20fair: up to 50'
    ])
    expect(rule('Precipitation in')).toEqual([
      'Precipitation in an hour, mm',
      'good: up to 0.1fair: up to 1',
      'good: nonefair: up to 0.3',
      'good: up to 0.1fair: up to 0.5',
      // The same limit for both: beyond it, better not.
      'good: none',
      'good: none'
    ])
    expect(rule('Humidity')?.[4]).toBe('good: up to 65fair: up to 80')
    expect(rule('Smog')?.[1]).toBe('good: up to 60fair: up to 80')
    Object.assign(useSettingsStore(), { temperatureUnit: 'f', windUnit: 'ms' })
    await vi.waitFor(() => expect(rule('Temperature')?.[0]).toBe('Temperature, °F'))
    expect(rule('Temperature')?.[4]).toBe('good: from 54fair: from 41')
    expect(rule('Wind')?.slice(0, 2)).toEqual([
      'Wind gusts, m/s',
      'good: up to 11.1fair: up to 16.7'
    ])
    expect(rows(wrapper)[0]?.slice(2)).toEqual(['46', '45', '15.3'])
    wrapper.unmount()
  })
})

describe('the planner without a place', () => {
  it('asks for one, and offers the place viewed last', async () => {
    const wrapper = await open('/pl/planner', false)
    expect(wrapper.get('h1').text()).toBe('Planer')
    expect(wrapper.find('main input').exists()).toBe(true)
    expect(wrapper.find('main a[href*="/planner"]').exists()).toBe(false)
    await expectNoAxeViolations(document.body)
    wrapper.unmount()
    // Viewing its planner makes a place the last one.
    ;(await open()).unmount()
    const again = await open('/pl/planner', false)
    expect(again.get('main a[href="/pl/place/3094802-krakow/planner"]').text()).toBe(
      'Ostatnio oglądane: Kraków'
    )
    again.unmount()
  })

  it('offers a position too, which has no name', async () => {
    const position = { id: null, lang: 'pl', name: '', latitude: 50.06, longitude: 19.94 } as const
    const places = usePlacesStore()
    places.setOwnPosition('@50.06,19.94')
    places.remember({ ...position, slug: '@50.06,19.94' })
    const mine = await open('/pl/planner', false)
    expect(mine.get('main a[href="/pl/place/@50.06,19.94/planner"]').text()).toBe(
      'Ostatnio oglądane: Moja lokalizacja'
    )
    mine.unmount()
    places.setOwnPosition('')
    places.remember({ ...position, latitude: 50.1, slug: '@50.1,19.94' })
    const other = await open('/pl/planner', false)
    expect(other.get('main a[href="/pl/place/@50.1,19.94/planner"]').text()).toBe(
      'Ostatnio oglądane: 50,1°\u00a0N, 19,94°\u00a0E'
    )
    other.unmount()
  })
})
