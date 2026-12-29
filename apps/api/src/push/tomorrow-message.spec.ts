import type { ForecastDay, SavedPlace } from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import { tomorrowMessage } from './tomorrow-message.js'

const ORIGIN = 'https://weather.example'
const ALL = ['frost', 'heat', 'wind', 'rain'] as const
const place = (id: number, pl: string, en?: string): SavedPlace => ({
  id,
  names: { pl, en },
  admin1: null,
  country: null,
  latitude: 50,
  longitude: 20
})
/** A mild day: nothing passes a limit. */
const day = (more: Partial<ForecastDay> = {}): ForecastDay => ({
  date: '2026-12-30',
  weatherCode: 3,
  temperatureMax: 8,
  temperatureMin: 2,
  precipitationSum: 1,
  precipitationProbabilityMax: 20,
  sunrise: null,
  sunset: null,
  windSpeedMax: 20,
  windGustsMax: 40,
  uvIndexMax: 1,
  ...more
})
const krakow = place(3094802, 'Kraków', 'Krakow')
const zakopane = place(3080866, 'Zakopane')
const shown = (...args: Parameters<typeof tomorrowMessage>) => {
  const message = tomorrowMessage(...args)
  return message && [message.notification.title, message.notification.body]
}
const one = (more: Partial<ForecastDay>, kinds: Parameters<typeof tomorrowMessage>[2] = ALL) =>
  shown('pl', ORIGIN, kinds, [{ place: krakow, day: day(more) }])

describe('tomorrowMessage', () => {
  it('names what comes and says where, in one message for all places', () => {
    const places = [
      { place: zakopane, day: day({ temperatureMin: -11.2, temperatureMax: -3 }) },
      { place: place(1, 'Mielec'), day: day() },
      { place: krakow, day: day({ windGustsMax: 84.6 }) }
    ]
    expect(tomorrowMessage('pl', ORIGIN, ALL, places)).toEqual({
      web_push: 8030,
      notification: {
        title: 'Jutro: mróz i silny wiatr',
        body: 'Zakopane: najniżej −11\u00a0°C. Kraków: porywy do 85\u00a0km/h.',
        lang: 'pl',
        navigate: `${ORIGIN}/pl/`
      }
    })
    expect(shown('en', ORIGIN, ALL, places)).toEqual([
      'Tomorrow: frost and strong wind',
      'Zakopane: down to −11\u00a0°C. Krakow: gusts up to 85\u00a0km/h.'
    ])
  })

  it('opens the page of the place when nothing comes to the others', () => {
    const places = [
      { place: zakopane, day: day() },
      { place: krakow, day: day({ temperatureMax: 34 }) }
    ]
    const { navigate } = tomorrowMessage('en', ORIGIN, ALL, places)!.notification
    expect(navigate).toBe(`${ORIGIN}/en/place/3094802`)
  })

  it.each([
    // A half counts away from zero, as on the pages.
    ['frost', { temperatureMin: -0.5 }, { temperatureMin: -0.4 }, 'Kraków: najniżej −1\u00a0°C.'],
    ['heat', { temperatureMax: 29.5 }, { temperatureMax: 29.4 }, 'Kraków: do 30\u00a0°C.'],
    ['wind', { windGustsMax: 69.5 }, { windGustsMax: 69.4 }, 'Kraków: porywy do 70\u00a0km/h.'],
    ['rain', { precipitationSum: 19.5 }, { precipitationSum: 19.4 }, 'Kraków: opad 20\u00a0mm.']
  ] as const)('counts %s from its limit, as the message says it', (kind, over, under, body) => {
    expect(one(over)?.[1]).toBe(body)
    expect(one(under)).toBeNull()
    // Nobody asked for it.
    const others = ALL.filter((other) => other !== kind)
    expect(one(over, others)).toBeNull()
  })

  it('says nothing of what the source does not know', () => {
    const unknown = { temperatureMax: null, temperatureMin: null, precipitationSum: null }
    expect(one({ ...unknown, windGustsMax: null })).toBeNull()
  })

  it('calls snow by its name', () => {
    const snow = { weatherCode: 75, precipitationSum: 25, temperatureMin: -4 }
    expect(one(snow)).toEqual([
      'Jutro: mróz i intensywny śnieg',
      'Kraków: najniżej −4\u00a0°C, opad 25\u00a0mm.'
    ])
  })

  it('uses the units of the person', () => {
    const units = { temperatureUnit: 'f', windUnit: 'ms' } as const
    const cold = day({ temperatureMin: -20, windGustsMax: 90 })
    expect(shown('en', ORIGIN, ALL, [{ place: zakopane, day: cold }], units)?.[1]).toBe(
      'Zakopane: down to −4\u00a0°F, gusts up to 25\u00a0m/s.'
    )
    const mph = { temperatureUnit: 'c', windUnit: 'mph' } as const
    expect(shown('en', ORIGIN, ['wind'], [{ place: zakopane, day: cold }], mph)?.[1]).toBe(
      'Zakopane: gusts up to 56\u00a0mph.'
    )
    // The limit itself, as the settings show it.
    const gusty = [{ place: zakopane, day: day({ windGustsMax: 70 }) }]
    expect(shown('pl', ORIGIN, ALL, gusty, units)?.[1]).toBe('Zakopane: porywy do 19,4\u00a0m/s.')
    expect(shown('en', ORIGIN, ALL, gusty, units)?.[1]).toBe('Zakopane: gusts up to 19.4\u00a0m/s.')
  })

  it('counts and writes as the pages do in those units, not from the rounded degrees', () => {
    const units = { temperatureUnit: 'f', windUnit: 'ms' } as const
    const say = (more: Partial<ForecastDay>) =>
      shown('en', ORIGIN, ALL, [{ place: zakopane, day: day(more) }], units)?.[1]
    expect(say({ temperatureMin: -11.4 })).toBe('Zakopane: down to 11\u00a0°F.')
    expect(say({ windGustsMax: 70.4 })).toBe('Zakopane: gusts up to 19.6\u00a0m/s.')
    // Below the limits as the settings show them: 86 °F and 19.4 m/s.
    expect(say({ temperatureMax: 29.6, windGustsMax: 69.5 })).toBeUndefined()
  })

  it('names four places at most', () => {
    const cold = (count: number) =>
      Array.from({ length: count }, (_, i) => ({
        place: place(i + 1, `M${i + 1}`),
        day: day({ temperatureMin: -5 })
      }))
    expect(shown('pl', ORIGIN, ALL, cold(4))?.[1]).toMatch(/^M1: .* M4: najniżej −5\u00a0°C\.$/)
    expect(shown('pl', ORIGIN, ALL, cold(5))?.[1]).toMatch(
      /^M1: .* M3: [^.]+\. Także w 2 innych miejscach\.$/
    )
    expect(shown('en', ORIGIN, ALL, cold(9))?.[1]).toMatch(/Also in 6 other places\.$/)
  })
})
