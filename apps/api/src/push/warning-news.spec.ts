import type { MeteoWarning, SavedPlace } from '@weatherhub/shared'
import { describe, expect, it } from 'vitest'
import { type ToldWarning, isQuiet, warningNews } from './warning-news.js'

const NOW = new Date('2026-12-29T15:40:00Z')
const at = (hours: number) => new Date(NOW.getTime() + hours * 3_600_000).toISOString()

const KRAKOW = '1261'
const MIELEC = '1811'
const place = (id: number, name: string): SavedPlace => ({
  id,
  names: { pl: name },
  admin1: null,
  country: null,
  latitude: 50,
  longitude: 20
})
const krakow = { place: place(1, 'Kraków'), county: KRAKOW }
const mielec = { place: place(2, 'Mielec'), county: MIELEC }
const wind = (more: Partial<MeteoWarning> = {}): MeteoWarning => ({
  id: 'Kr1',
  event: 'Silny wiatr',
  level: 1,
  probability: 80,
  from: at(16),
  to: at(28),
  publishedAt: at(-1),
  text: 'Wieje.',
  comment: null,
  counties: [KRAKOW, MIELEC],
  ...more
})

/** What is sent for each list in turn; every message gets through. */
function run(
  lists: MeteoWarning[][],
  { places = [krakow, mielec], hoursApart = 0.1, told = [] as ToldWarning[] } = {}
) {
  return lists.map((warnings, i) => {
    const result = warningNews(
      warnings,
      places,
      told,
      new Date(NOW.getTime() + i * hoursApart * 3_600_000)
    )
    told = result.told.map((one) => ({ ...one, sent: true }))
    return result.news.map(({ warning, places }) => [
      warning.id,
      ...places.map(({ names }) => names.pl)
    ])
  })
}

describe('warningNews', () => {
  it('tells once of a warning, with every place it is for', () => {
    expect(run([[wind()], [wind()]])).toEqual([[['Kr1', 'Kraków', 'Mielec']], []])
  })

  it('leaves out warnings for other counties, and those that have ended', () => {
    const list = [wind({ counties: ['0201'] }), wind({ from: at(-9), to: at(0) })]
    expect(run([list])).toEqual([[]])
    expect(run([[wind()]], { places: [] })).toEqual([[]])
  })

  it('tells again when the level goes up, whether or not IMGW gives it a new id', () => {
    const raised = [[wind()], [wind({ level: 2 })], [wind({ id: 'Kr2', level: 3 })]]
    expect(run(raised).map((news) => news.length)).toEqual([1, 1, 1])
  })

  it('does not tell again when a warning is issued anew, or the level goes down', () => {
    const lists = [
      [wind({ level: 2 })],
      [wind({ id: 'Kr2', level: 2, to: at(30) })],
      [wind({ id: 'Kr3', level: 1 })],
      [wind({ id: 'Kr4', level: 2 })]
    ]
    expect(run(lists).map((news) => news.length)).toEqual([1, 0, 0, 0])
  })

  it('tells of another event, and of the same one later', () => {
    const lists = [
      [wind()],
      [wind(), wind({ id: 'Kr2', event: 'Opady marznące' })],
      [wind(), wind({ id: 'Kr3', from: at(28), to: at(40) })]
    ]
    expect(run(lists).map((news) => news.map(([id]) => id))).toEqual([['Kr1'], ['Kr2'], ['Kr3']])
  })

  it('tells apart events it has no name for', () => {
    const list = [wind({ event: 'Trąba powietrzna' }), wind({ id: 'Kr2', event: 'Gołoledź' })]
    expect(run([list, list]).map((news) => news.length)).toEqual([2, 0])
  })

  it('knows an event by either of the names IMGW has for it', () => {
    const lists = [[wind({ event: 'Gęsta mgła' })], [wind({ id: 'Kr2', event: 'silna  mgła' })]]
    expect(run(lists)[1]).toEqual([])
  })

  it('tells of the most serious of two for one place at one time, and of no other', () => {
    expect(run([[wind(), wind({ id: 'Kr2', level: 2 })], [wind()]])).toEqual([
      [['Kr2', 'Kraków', 'Mielec']],
      []
    ])
  })

  it('gives the most serious last: a phone shows it on top', () => {
    const list = [wind({ id: 'red', level: 3 }), wind({ id: 'yellow', event: 'Burze' })]
    expect(run([list])[0]!.map(([id]) => id)).toEqual(['yellow', 'red'])
  })

  it('names only the places it has not told of yet', () => {
    const lists = [
      [wind({ counties: [KRAKOW] })],
      [wind({ counties: [KRAKOW] }), wind({ id: 'Rz1', counties: [MIELEC] })],
      [wind({ id: 'Kr2' })]
    ]
    expect(run(lists)).toEqual([[['Kr1', 'Kraków']], [['Rz1', 'Mielec']], []])
  })

  it('tells again when a warning goes on after the time it was told to end', () => {
    const longer = wind({ id: 'Kr2', from: at(-5), to: at(6) })
    const lists = [[wind({ from: at(-5), to: at(1) })], [longer], [longer]]
    expect(run(lists, { hoursApart: 0.6 }).map((news) => news.length)).toEqual([1, 0, 1])
  })

  it('tells once of a warning that ends when it begins, or before', () => {
    for (const to of [at(2), at(1)]) {
      const list = [wind({ from: at(2), to })]
      expect(run([list, list]).map((news) => news.length)).toEqual([1, 0])
    }
  })

  it('forgets what has ended', () => {
    const { told } = warningNews([wind({ from: at(-5), to: at(1) })], [krakow], [], NOW)
    expect(told).toHaveLength(1)
    expect(warningNews([], [krakow], told, new Date(at(1))).told).toEqual([])
  })

  it('tries again when a message did not get through, but not at once: it may be on its way', () => {
    const first = warningNews([wind()], [krakow], [], NOW)
    const later = (minutes: number) => new Date(NOW.getTime() + minutes * 60_000)
    expect(warningNews([wind()], [krakow], first.told, later(3)).news).toEqual([])
    const second = warningNews([wind()], [krakow], first.told, later(5))
    expect(second.news).toHaveLength(1)
    expect(second.told).toHaveLength(1)
    expect(second.told[0]!.id).toBe(second.news[0]!.id)
  })
})

describe('isQuiet', () => {
  it.each([
    ['2026-12-29T20:59:00Z', false],
    ['2026-12-29T21:00:00Z', true],
    ['2026-12-30T05:59:00Z', true],
    ['2026-12-30T06:00:00Z', false],
    // Summer time: two hours ahead of UTC.
    ['2026-07-01T20:00:00Z', true],
    ['2026-07-01T05:00:00Z', false]
  ])('at %s in Poland: %s', (time, quiet) => {
    expect(isQuiet(new Date(time))).toBe(quiet)
  })
})
