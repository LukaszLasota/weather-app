import type { ForecastResponse } from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import { airFixture } from '../../test/air-fixture'
import { forecastFixture } from '../../test/forecast-fixture'
import {
  type Activity,
  type PlannerDay,
  type PlannerHour,
  betterDay,
  dayToPlan,
  planActivity,
  planDay,
  plannerDays,
  rateHour,
  smogKnown
} from './planner'

/** An hour good for everything. */
const fine: PlannerHour = {
  time: '2026-06-10T12:00',
  hour: 12,
  temperature: 18,
  apparentTemperature: 17,
  humidity: 50,
  precipitationProbability: 0,
  precipitation: 0,
  windGusts: 15,
  weatherCode: 1,
  smog: 20,
  dark: false
}
const rate = (activity: Activity, change: Partial<PlannerHour> = {}) => {
  const rated = rateHour(activity, { ...fine, ...change })
  return rated && [rated.rating, ...rated.reasons].join(' ')
}
/** A day of such hours from `first` on, each with its change. */
const dayOf = (first: number, changes: Partial<PlannerHour>[], ahead = 0): PlannerDay => ({
  date: `2026-06-${10 + ahead}`,
  ahead,
  hours: changes.map((change, i) => ({
    ...fine,
    time: `2026-06-${10 + ahead}T${String(first + i).padStart(2, '0')}:00`,
    hour: first + i,
    ...change
  }))
})
const times = <T>(count: number, value: T): T[] => Array.from({ length: count }, () => value)

describe('rateHour', () => {
  it('finds a fine hour good for everything', () => {
    for (const activity of ['run', 'bike', 'walk', 'laundry', 'grill'] as const)
      expect(rate(activity)).toBe('good')
  })

  // Every threshold of the plan, on it and just past it.
  it.each([
    ['run', 'apparentTemperature', [3, 18], [-10, 26], ['cool', 'warm', 'cold', 'hot']],
    ['bike', 'apparentTemperature', [10, 27], [2, 33], ['cool', 'warm', 'cold', 'hot']],
    ['walk', 'apparentTemperature', [8, 27], [-5, 32], ['cool', 'warm', 'cold', 'hot']],
    ['laundry', 'temperature', [12, null], [5, null], ['cool', '', 'cold', '']],
    ['grill', 'temperature', [15, null], [8, null], ['cool', '', 'cold', '']],
    ['run', 'precipitationProbability', [null, 30], [null, 60], ['', 'mayRain', '', 'rain']],
    ['bike', 'precipitationProbability', [null, 20], [null, 50], ['', 'mayRain', '', 'rain']],
    ['walk', 'precipitationProbability', [null, 30], [null, 60], ['', 'mayRain', '', 'rain']],
    ['laundry', 'precipitationProbability', [null, 20], [null, 40], ['', 'mayRain', '', 'rain']],
    ['grill', 'precipitationProbability', [null, 20], [null, 40], ['', 'mayRain', '', 'rain']],
    ['run', 'precipitation', [null, 0.1], [null, 1], ['', 'mayRain', '', 'rain']],
    ['bike', 'precipitation', [null, 0], [null, 0.3], ['', 'mayRain', '', 'rain']],
    ['walk', 'precipitation', [null, 0.1], [null, 0.5], ['', 'mayRain', '', 'rain']],
    ['laundry', 'precipitation', [null, 0], [null, 0], ['', 'mayRain', '', 'rain']],
    ['grill', 'precipitation', [null, 0], [null, 0], ['', 'mayRain', '', 'rain']],
    ['run', 'windGusts', [null, 40], [null, 60], ['', 'wind', '', 'strongWind']],
    ['bike', 'windGusts', [null, 35], [null, 50], ['', 'wind', '', 'strongWind']],
    ['walk', 'windGusts', [null, 45], [null, 65], ['', 'wind', '', 'strongWind']],
    ['laundry', 'windGusts', [null, 50], [null, 65], ['', 'wind', '', 'strongWind']],
    ['grill', 'windGusts', [null, 30], [null, 45], ['', 'wind', '', 'strongWind']],
    ['laundry', 'humidity', [null, 65], [null, 80], ['', 'humid', '', 'tooHumid']],
    ['run', 'smog', [null, 60], [null, 80], ['', 'smog', '', 'heavySmog']],
    ['bike', 'smog', [null, 60], [null, 80], ['', 'smog', '', 'heavySmog']],
    ['walk', 'smog', [null, 60], [null, 80], ['', 'smog', '', 'heavySmog']]
  ] as const)('%s by %s', (activity, condition, good, fair, words) => {
    /** What the table still shows as the limit is not past it. */
    const [still, past] = condition === 'precipitation' ? [0.04, 0.06] : [0.49, 0.51]
    const at = (value: number) => rate(activity, { [condition]: value })
    ;[0, 1].forEach((side) => {
      const sign = side === 0 ? -1 : 1
      const [goodEnd, fairEnd] = [good[side], fair[side]]
      if (goodEnd === null || goodEnd === undefined || typeof fairEnd !== 'number') return
      expect(at(goodEnd)).toBe('good')
      expect(at(goodEnd + sign * still)).toBe('good')
      if (goodEnd !== fairEnd) {
        expect(at(goodEnd + sign * past)).toBe(`fair ${words[side]}`)
        expect(at(fairEnd)).toBe(`fair ${words[side]}`)
        expect(at(fairEnd + sign * still)).toBe(`fair ${words[side]}`)
      }
      expect(at(fairEnd + sign * past)).toBe(`poor ${words[side + 2]}`)
    })
  })

  it('does not mind heat for the laundry and the grill, nor the smog', () => {
    for (const activity of ['laundry', 'grill'] as const)
      expect(rate(activity, { temperature: 38, smog: 150 })).toBe('good')
  })

  it('goes by the worst condition and says only what decided', () => {
    expect(rate('run', { apparentTemperature: 1, windGusts: 70 })).toBe('poor strongWind')
    expect(rate('run', { apparentTemperature: 1, windGusts: 50, smog: 70 })).toBe(
      'fair cool wind smog'
    )
    expect(rate('run', { precipitation: 3, precipitationProbability: 90 })).toBe('poor rain')
  })

  it('never takes a storm or freezing rain, and does not call it rain as well', () => {
    for (const weatherCode of [95, 96, 99])
      expect(rate('walk', { weatherCode, precipitation: 4 })).toBe('poor storm')
    for (const weatherCode of [56, 57, 66, 67])
      expect(rate('run', { weatherCode, precipitation: 2 })).toBe('poor freezingRain')
    expect(rate('grill', { weatherCode: 95 })).toBe('poor storm')
  })

  it('calls snow snow', () => {
    const cold = { apparentTemperature: 3, temperature: 3, precipitation: 2 }
    expect(rate('run', { ...cold, weatherCode: 73 })).toBe('poor snow')
    expect(rate('run', { ...cold, weatherCode: 61 })).toBe('poor rain')
    // Likely, but the code says nothing of it: by the frost.
    const likely = { apparentTemperature: 3, precipitationProbability: 90, weatherCode: 3 }
    expect(rate('run', { ...likely, temperature: -1 })).toBe('poor snow')
    expect(rate('run', { ...likely, temperature: 1 })).toBe('poor rain')
    // Drizzle at -1 °C is still no snow.
    expect(rate('run', { ...likely, temperature: -1, weatherCode: 51 })).toBe('poor rain')
  })

  it('takes sport and a walk after dark as fair at best', () => {
    for (const activity of ['run', 'bike', 'walk'] as const)
      expect(rate(activity, { dark: true })).toBe('fair dark')
    for (const activity of ['laundry', 'grill'] as const)
      expect(rate(activity, { dark: true })).toBe('good')
    expect(rate('run', { dark: true, windGusts: 70 })).toBe('poor strongWind')
  })

  it('takes the rain as the table shows it: 0.04 mm is "0 mm"', () => {
    expect(rate('laundry', { precipitation: 0.04 })).toBe('good')
    expect(rate('laundry', { precipitation: 0.05 })).not.toBe('good')
    expect(rate('run', { precipitation: 0.54 })).toBe(rate('run', { precipitation: 0.5 }))
  })

  it('rates nothing without what it goes by, but the smog', () => {
    expect(rate('run', { smog: null })).toBe('good')
    expect(rate('run', { apparentTemperature: null })).toBeNull()
    expect(rate('run', { temperature: null })).toBe('good')
    expect(rate('laundry', { humidity: null })).toBeNull()
    expect(rate('run', { precipitationProbability: null })).toBeNull()
  })
})

describe('plannerDays', () => {
  /** 15:20 in Kraków on 17 December 2026; the fixture starts at 15:00. */
  const NOW = new Date('2026-12-17T14:20:00Z')
  const air = airFixture({}, NOW.getTime())

  it('gives the hours from 6 to 23, from this one on, by day', () => {
    const days = plannerDays(forecastFixture(), air, NOW)
    expect(days.map(({ date, ahead, hours }) => [date, ahead, hours[0]?.hour, hours.at(-1)?.hour]))
      // The forecast ends with the hour from 14:00 on the 19th.
      .toEqual([
        ['2026-12-17', 0, 15, 22],
        ['2026-12-18', 1, 6, 22],
        ['2026-12-19', 2, 6, 14]
      ])
  })

  it('leaves out hours gone by, and days with none left', () => {
    const later = new Date('2026-12-17T22:10:00Z')
    const days = plannerDays(forecastFixture(), air, later)
    expect(days.map(({ ahead }) => ahead)).toEqual([1, 2])
    // The night between: still "today" at the place.
    const evening = plannerDays(forecastFixture(), air, new Date('2026-12-17T21:59:00Z'))
    expect(evening[0]?.hours.map(({ hour }) => hour)).toEqual([22])
    expect(plannerDays(forecastFixture(), air, new Date('2026-12-20T12:00:00Z'))).toEqual([])
  })

  it('has the same values for an hour as the table and the chart', () => {
    const forecast = forecastFixture(({ hourly }) => {
      Object.assign(hourly[0]!, { temperature: 1, apparentTemperature: -1, humidity: 81 })
      Object.assign(hourly[0]!, { precipitation: 0.4, precipitationProbability: 40, windGusts: 41 })
      Object.assign(hourly[0]!, { weatherCode: 61 })
      Object.assign(hourly[1]!, { precipitation: 9, precipitationProbability: 99, windGusts: 99 })
      Object.assign(hourly[1]!, { weatherCode: 95 })
    })
    expect(plannerDays(forecast, air, NOW)[0]?.hours[0]).toEqual({
      time: '2026-12-17T15:00',
      hour: 15,
      temperature: 1,
      apparentTemperature: -1,
      humidity: 81,
      precipitation: 0.4,
      precipitationProbability: 40,
      windGusts: 41,
      weatherCode: 61,
      smog: 35,
      dark: false
    })
  })

  it('calls an hour dark by its middle', () => {
    // Sunrise 7:28, sunset 15:41.
    const [today, tomorrow] = plannerDays(forecastFixture(), air, NOW)
    expect(today?.hours.map(({ dark }) => dark)).toEqual([false, ...times(7, true)])
    expect(tomorrow?.hours.slice(0, 3).map(({ dark }) => dark)).toEqual([true, false, false])
  })

  it('knows a polar night and a polar day', () => {
    const with2 = (sunrise: string | null, sunset: string | null) =>
      plannerDays(
        forecastFixture(({ daily }) => Object.assign(daily[1]!, { sunrise, sunset })),
        air,
        NOW
      )[1]!.hours.map(({ dark }) => dark)
    expect(with2('2026-12-18T00:00', '2026-12-18T00:00')).toEqual(times(17, true))
    expect(with2('2026-12-18T00:00', '2026-12-19T00:00')).toEqual(times(17, false))
    expect(with2(null, null)).toEqual(times(17, false))
    // Sunset in the very middle of the last hour.
    expect(with2('2026-12-18T05:00', '2026-12-18T22:30')).toEqual([...times(16, false), true])
  })

  it('matches the smog by the hour in UTC, also with half an hour between', () => {
    /** That of 15:00 to 16:00, asked for so many minutes after 15:00: the API begins with the current hour of UTC. */
    const smogAt = (utcOffsetSeconds: number, minutes = 10) => {
      const forecast = forecastFixture(({ location }) =>
        Object.assign(location, { utcOffsetSeconds })
      )
      const now = Date.parse('2026-12-17T15:00:00Z') - utcOffsetSeconds * 1000 + minutes * 60_000
      const first = Math.floor(now / 3_600_000)
      const hours = Array.from({ length: 48 }, (_, i) => ({
        time: new Date((first + i) * 3_600_000).toISOString(),
        europeanAqi: (first + i) % 24
      }))
      return plannerDays(forecast, { ...air, hours }, new Date(now))[0]?.hours[0]?.smog
    }
    expect(smogAt(3600)).toBe(14)
    expect(smogAt(0)).toBe(15)
    expect(smogAt(0, 55)).toBe(15)
    // 15:00 in Delhi is 9:30 UTC, and in Kathmandu 9:15: the one in the middle of the hour.
    for (const minutes of [10, 50]) {
      expect(smogAt(19_800, minutes)).toBe(10)
      expect(smogAt(20_700, minutes)).toBe(10)
      expect(smogAt(-9_000, minutes)).toBe(18)
    }
  })

  it('goes without the smog when there is none, or an answer from before it had hours', () => {
    const smogOf = (one: Parameters<typeof plannerDays>[1]) =>
      smogKnown(plannerDays(forecastFixture(), one, NOW)[0]!)
    expect(smogOf(air)).toBe('all')
    expect(smogOf(null)).toBe('none')
    const { model, station } = air
    expect(smogOf({ model, station } as typeof air)).toBe('none')
    expect(smogOf({ ...air, hours: air.hours.slice(0, 3) })).toBe('some')
  })

  it('takes a forecast kept from before it had the new values', () => {
    const old = forecastFixture()
    for (const hour of old.hourly as Partial<ForecastResponse['hourly'][number]>[]) {
      delete hour.apparentTemperature
      delete hour.humidity
      delete hour.windGusts
    }
    const [today] = plannerDays(old, air, NOW)
    expect(today?.hours[0]).toMatchObject({ apparentTemperature: null, windGusts: null })
    expect(planActivity('run', today!)).toMatchObject({ rated: false, best: null, note: null })
  })
})

describe('dayToPlan', () => {
  const days = [0, 1, 2].map((ahead) => dayOf(6, [{}], ahead))
  it('is today until 18:00, then tomorrow', () => {
    expect(dayToPlan(days, '2026-06-10T00:10')?.ahead).toBe(0)
    expect(dayToPlan(days, '2026-06-10T17:59')?.ahead).toBe(0)
    expect(dayToPlan(days, '2026-06-10T18:00')?.ahead).toBe(1)
  })
  it('takes what there is', () => {
    expect(dayToPlan(days.slice(0, 1), '2026-06-10T19:00')?.ahead).toBe(0)
    expect(dayToPlan(days.slice(2), '2026-06-10T10:00')?.ahead).toBe(2)
    expect(dayToPlan([], '2026-06-10T10:00')).toBeNull()
  })
})

describe('planActivity', () => {
  const wet = { precipitation: 2 }
  const windy = { windGusts: 50 }

  it('picks the longest run of good hours, of equal ones the first', () => {
    const day = dayOf(6, [{}, {}, wet, {}, {}, {}, wet, {}, {}, {}])
    expect(planActivity('run', day).best).toEqual({ from: 9, to: 12, rating: 'good' })
  })

  it('says when it is worst, or worse, or that it is always good', () => {
    const note = (changes: Partial<PlannerHour>[]) => planActivity('run', dayOf(6, changes)).note
    expect(note([{}, {}, windy, wet, wet, { ...wet, windGusts: 70 }, {}])).toEqual({
      kind: 'poor',
      span: { from: 9, to: 12 },
      reasons: ['rain', 'strongWind']
    })
    expect(note([{}, windy, {}, {}])).toEqual({
      kind: 'fair',
      span: { from: 7, to: 8 },
      reasons: ['wind']
    })
    expect(note([{}, {}])).toEqual({ kind: 'always', reasons: [] })
    // An hour nobody can rate: not "always".
    expect(note([{}, { windGusts: null }])).toBeNull()
  })

  it('falls back on fair hours and says why they are no better', () => {
    const day = dayOf(6, [wet, windy, { ...windy, dark: true }, wet])
    expect(planActivity('run', day)).toMatchObject({
      best: { from: 7, to: 9, rating: 'fair' },
      note: { kind: 'why', reasons: ['wind', 'dark'] }
    })
  })

  it('has nothing for a bad day', () => {
    const plan = planActivity('run', dayOf(6, [wet, { ...wet, windGusts: 80 }]))
    expect(plan).toMatchObject({
      best: null,
      rated: true,
      note: { kind: 'why', reasons: ['rain', 'strongWind'] }
    })
  })

  it('wants three hours in a row for the laundry', () => {
    const plan = (changes: Partial<PlannerHour>[]) => planActivity('laundry', dayOf(9, changes))
    const damp = { humidity: 75 }
    expect(plan([wet, {}, {}, {}, wet]).best).toEqual({ from: 10, to: 13, rating: 'good' })
    // Two good ones with a fair one beside them: together long enough.
    expect(plan([wet, {}, {}, damp, wet])).toMatchObject({
      best: { from: 10, to: 13, rating: 'fair' },
      note: { kind: 'why', reasons: ['humid'] }
    })
    expect(plan([wet, {}, {}, wet])).toMatchObject({ best: null, note: { kind: 'short' } })
    expect(plan([wet, wet])).toMatchObject({ best: null, note: { kind: 'why' } })
  })

  it('does not join hours over one that could not be rated', () => {
    const day = dayOf(9, [{}, {}, { humidity: null }, {}])
    expect(planActivity('laundry', day).best).toBeNull()
    expect(planActivity('run', day).best).toEqual({ from: 9, to: 13, rating: 'good' })
  })
})

describe('betterDay', () => {
  const storm = { weatherCode: 95, windGusts: 80 }
  const bad = dayOf(6, [storm, { ...storm, dark: true }], 0)
  const good = dayOf(6, times(4, {}), 1)
  const fairer = dayOf(6, times(4, { temperature: 13 }), 2)

  it('points from a day good for nothing to the day good for the most', () => {
    expect(betterDay([bad, fairer, good], bad)).toEqual({
      reasons: ['storm', 'strongWind'],
      day: good
    })
  })
  it('names three reasons at most, the most frequent first', () => {
    const awful = { windGusts: 80, apparentTemperature: -20, humidity: 95, weatherCode: 95 }
    const day = dayOf(6, times(3, { ...awful, temperature: -20, smog: 120 }), 0)
    expect(betterDay([day, good], day)?.reasons).toEqual(['storm', 'cold', 'strongWind'])
  })
  it('says nothing when the day is good for something, or no day is', () => {
    expect(betterDay([bad, good], good)).toBeNull()
    expect(planDay(fairer).filter(({ best }) => best?.rating === 'good')).toHaveLength(4)
    expect(betterDay([fairer, good], fairer)).toBeNull()
    expect(betterDay([bad], bad)).toBeNull()
  })
  it('does not blame the evening', () => {
    const dim = dayOf(6, times(3, { dark: true, temperature: 3, humidity: 90 }), 0)
    expect(planDay(dim).some(({ best }) => best?.rating === 'good')).toBe(false)
    expect(betterDay([dim, good], dim)?.reasons).not.toContain('dark')
  })
})
