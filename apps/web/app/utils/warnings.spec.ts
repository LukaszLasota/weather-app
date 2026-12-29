import { warningEvent } from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import {
  WARNINGS_NOW,
  droughtFixture,
  riseFixture,
  warningFixture,
  warningsFixture
} from '../../test/warnings-fixture'
import en from '../../i18n/locales/en.json'
import {
  clockSkew,
  isCityCounty,
  isInForce,
  isWarnings,
  polishOffsetSeconds,
  riverWarningsFor,
  warningsFor,
  warningsNotes
} from './warnings'

const at = (hours: number) => new Date(WARNINGS_NOW + hours * 3_600_000).toISOString()

// IMGW's table of criteria (2017) and the names in its warnings of 2026.
const NAMES = [
  'Burze',
  'Burze z gradem',
  'Gęsta mgła',
  'Intensywne opady deszczu',
  'Intensywne opady śniegu',
  'Mgła intensywnie osadzająca szadź',
  'Oblodzenie',
  'Opady marznące',
  'Opady śniegu',
  'Przymrozki',
  'Roztopy',
  'Silna mgła',
  'Silny deszcz z burzami',
  'Silny mróz',
  'Silny wiatr',
  'Upał',
  'Zawieje/zamiecie śnieżne',
  'Zawieje / zamiecie śnieżne',
  // The ones about rivers.
  'Gwałtowne wzrosty stanów wody',
  'Wezbranie z przekroczeniem stanów ostrzegawczych',
  'Wezbranie z przekroczeniem stanów alarmowych',
  'Susza hydrologiczna'
]

describe('warningEvent', () => {
  it.each(NAMES)('knows %s, with a translation', (name) => {
    const key = warningEvent(name)
    expect(key).not.toBeNull()
    expect(Object.keys(en.warnings.event)).toContain(key)
  })

  it('has none for a name it does not know', () => {
    expect(warningEvent('Trąba powietrzna')).toBeNull()
    expect(warningEvent('constructor')).toBeNull()
    expect(warningEvent('')).toBeNull()
  })
})

describe('warningsFor', () => {
  it('keeps those for the county that have not ended, the most serious first', () => {
    const list = [
      warningFixture({ id: 'later', level: 1, from: at(3) }),
      warningFixture({ id: 'sooner', level: 1, from: at(1) }),
      warningFixture({ id: 'ended', level: 3, to: at(0) }),
      warningFixture({ id: 'elsewhere', level: 3, counties: ['0201'] }),
      warningFixture({ id: 'serious', level: 3, from: at(4) })
    ]
    expect(warningsFor(list, '1811', WARNINGS_NOW).map((w) => w.id)).toEqual([
      'serious',
      'sooner',
      'later'
    ])
    expect(list[0]!.id).toBe('later')
  })
})

describe('riverWarningsFor', () => {
  it('keeps those in the voivodeship that have not ended, droughts last', () => {
    const list = [
      droughtFixture({ id: 'drought' }),
      riseFixture({ id: 'ended', to: at(0) }),
      riseFixture({ id: 'later', from: at(2) }),
      riseFixture({ id: 'sooner' }),
      riseFixture({ id: 'high', level: 3, from: at(4) }),
      riseFixture({ id: 'unknown', areas: [{ voivodeship: null, description: 'zlewnia X' }] })
    ]
    const ids = (code: '12' | '24' | '02') =>
      riverWarningsFor(list, code, WARNINGS_NOW).map((w) => w.id)
    expect(ids('12')).toEqual(['high', 'sooner', 'later', 'drought'])
    expect(ids('24')).toEqual(['high', 'sooner', 'later'])
    expect(ids('02')).toEqual([])
  })
})

describe('warningsNotes', () => {
  const notes = (change: Partial<Parameters<typeof warningsNotes>[0]> = {}) =>
    warningsNotes({ status: 'ready', complete: true, warnings: [], staleSince: null, ...change })
  const old = { staleSince: '2026-12-23T11:00:00.000Z' }
  const some = { warnings: [warningFixture()] }

  it('says there are none only of a whole list', () => {
    expect(notes()).toEqual({ doubt: null, old: false, none: true })
    expect(notes(some)).toEqual({ doubt: null, old: false, none: false })
    expect(notes({ complete: false })).toEqual({ doubt: 'incomplete', old: false, none: false })
    expect(notes({ status: 'error' })).toEqual({ doubt: 'failed', old: false, none: false })
  })

  it('names the age of an old list, unless "none" or the failure already tells it', () => {
    expect(notes({ ...old, ...some })).toEqual({ doubt: null, old: true, none: false })
    expect(notes(old)).toEqual({ doubt: null, old: false, none: true })
    expect(notes({ ...old, complete: false }).old).toBe(true)
    expect(notes({ ...old, ...some, status: 'error' }).old).toBe(false)
  })
})

describe('isInForce', () => {
  it('is true from the first moment', () => {
    expect(isInForce(warningFixture({ from: at(0) }), WARNINGS_NOW)).toBe(true)
    expect(isInForce(warningFixture({ from: at(1) }), WARNINGS_NOW)).toBe(false)
  })
})

describe('clockSkew', () => {
  const skew = (minutes: number, stale = false) =>
    clockSkew({ fetchedAt: at(0), stale }, WARNINGS_NOW + minutes * 60_000) / 60_000 + 0

  it('is none for a list as old as the API gives them', () => {
    expect([-1, 0, 11].map((age) => skew(age))).toEqual([0, 0, 0])
    expect([12, 191].map((age) => skew(age, true))).toEqual([0, 0])
  })

  it('takes a wrong clock back to the time of the list', () => {
    expect([-120, 12].map((age) => skew(age))).toEqual([120, -12])
    expect(skew(192, true)).toBe(-192)
  })
})

describe('isCityCounty', () => {
  it('tells a city from a county around it', () => {
    const county = (code: string) => ({ code, name: 'x', voivodeship: '18' as const })
    expect(isCityCounty(county('1261'))).toBe(true)
    expect(isCityCounty(county('1465'))).toBe(true)
    expect(isCityCounty(county('1811'))).toBe(false)
    expect(isCityCounty(county('1438'))).toBe(false)
  })
})

describe('polishOffsetSeconds', () => {
  it('follows summer time', () => {
    expect(polishOffsetSeconds('2026-12-23T12:00:00Z')).toBe(3600)
    expect(polishOffsetSeconds('2026-07-01T12:00:00Z')).toBe(7200)
    expect(polishOffsetSeconds('2026-03-29T00:59:59Z')).toBe(3600)
    expect(polishOffsetSeconds('2026-03-29T01:00:00Z')).toBe(7200)
    expect(polishOffsetSeconds('2026-12-31T23:30:00Z')).toBe(3600)
    expect(polishOffsetSeconds('2026-12-23T11:04:00.734Z')).toBe(3600)
    expect(polishOffsetSeconds('nonsense')).toBe(0)
  })
})

describe('isWarnings', () => {
  it('accepts the answer, also without the weather list, and nothing else', () => {
    expect(isWarnings(warningsFixture())).toBe(true)
    expect(isWarnings({ meteo: null, hydro: null })).toBe(true)
    for (const body of ['<html>', null, {}, { meteo: null }, { meteo: {}, hydro: null }])
      expect(isWarnings(body)).toBe(false)
  })
})
