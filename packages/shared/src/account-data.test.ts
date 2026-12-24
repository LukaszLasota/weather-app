import { describe, expect, it } from 'vitest'
import { mergePlaces, mergeSettings, type SavedPlace } from './account-data.js'
import { MAX_SAVED_PLACES } from './limits.js'

const place = (id: number, extra: Partial<SavedPlace> = {}): SavedPlace => ({
  id,
  names: { pl: `Miejsce ${id}` },
  admin1: null,
  country: 'Polska',
  latitude: 50,
  longitude: 20,
  ...extra
})
const ids = (places: SavedPlace[]) => places.map(({ id }) => id)
const many = (from: number, count: number) =>
  Array.from({ length: count }, (_, index) => place(from + index))

describe('mergePlaces', () => {
  it("adds a guest's places after the account's, each once", () => {
    const { places, dropped } = mergePlaces([], [place(1), place(2)], [place(3), place(2)])
    expect(ids(places)).toEqual([3, 2, 1])
    expect(dropped).toEqual([])
  })

  it('takes over the list of an account without one, and the other way round', () => {
    expect(ids(mergePlaces([], [place(1)], []).places)).toEqual([1])
    expect(ids(mergePlaces([], [], [place(1)]).places)).toEqual([1])
  })

  it('keeps what either side added since the last common copy', () => {
    const base = [place(1)]
    const { places } = mergePlaces(base, [place(1), place(2)], [place(1), place(3)])
    expect(ids(places)).toEqual([1, 3, 2])
  })

  it('does not bring back what either side removed', () => {
    const base = [place(1), place(2), place(3)]
    expect(ids(mergePlaces(base, [place(1), place(3)], base).places)).toEqual([1, 3])
    expect(ids(mergePlaces(base, base, [place(2)]).places)).toEqual([2])
    expect(ids(mergePlaces(base, [place(1)], [place(2)]).places)).toEqual([])
  })

  it('keeps a place removed on one side away, though the other side renamed it', () => {
    const renamed = [place(1, { names: { pl: 'Nowa nazwa' } })]
    expect(mergePlaces([place(1)], renamed, []).places).toEqual([])
    expect(mergePlaces([place(1)], [], renamed).places).toEqual([])
  })

  it('collects the names learnt in both languages', () => {
    const local = place(1, { names: { en: 'Warsaw' } })
    const remote = place(1, { names: { pl: 'Warszawa' } })
    for (const base of [[], [place(1, { names: { pl: 'Warszawa' } })]])
      expect(mergePlaces(base, [local], [remote]).places[0]!.names).toEqual({
        pl: 'Warszawa',
        en: 'Warsaw'
      })
  })

  it("takes the account's version of a field, unless this browser changed it", () => {
    const base = [place(1)]
    const moved = { latitude: 51, longitude: 21 }
    const renamed = { names: { pl: 'Nowa nazwa' } }
    expect(mergePlaces(base, [place(1, moved)], [place(1, renamed)]).places).toEqual([
      place(1, { ...moved, ...renamed })
    ])
    expect(mergePlaces([], [place(1, moved)], [place(1, renamed)]).places).toEqual([
      place(1, renamed)
    ])
  })

  it('never mixes the two halves of a position', () => {
    const local = place(1, { latitude: 51 })
    const remote = place(1, { longitude: 21 })
    const { latitude, longitude } = mergePlaces([place(1)], [local], [remote]).places[0]!
    expect([latitude, longitude]).toEqual([51, 20])
  })

  it('drops the places added here first when there are too many, and says which', () => {
    const { places, dropped } = mergePlaces([], many(100, 5), many(1, 18))
    expect(places).toHaveLength(MAX_SAVED_PLACES)
    expect(ids(places).slice(-2)).toEqual([100, 101])
    expect(ids(dropped)).toEqual([102, 103, 104])
  })

  it('settles: joining the result again changes nothing', () => {
    const { places } = mergePlaces([place(9)], many(1, 15), many(10, 12))
    expect(mergePlaces(places, places, places)).toEqual({ places, dropped: [] })
  })
})

describe('mergeSettings', () => {
  const base = { unit: 'c', theme: 'system' }

  it("takes the account's settings at the first sign-in here", () => {
    const remote = { unit: 'f', theme: 'dark' }
    expect(mergeSettings(null, base, remote)).toEqual(remote)
  })

  it('gives an account without settings these', () => {
    expect(mergeSettings(null, base, null)).toEqual(base)
  })

  it('keeps a setting the account does not know yet', () => {
    const remote = { unit: 'f' } as typeof base
    expect(mergeSettings(null, base, remote)).toEqual({ unit: 'f', theme: 'system' })
  })

  it('keeps the field changed here, and takes the others', () => {
    const local = { unit: 'f', theme: 'system' }
    const remote = { unit: 'c', theme: 'dark' }
    expect(mergeSettings(base, local, remote)).toEqual({ unit: 'f', theme: 'dark' })
  })
})
