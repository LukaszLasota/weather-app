import { MAX_SAVED_PLACES, type SavedPlace } from '@weatherhub/shared'
import { createPinia, setActivePinia } from 'pinia'
import { beforeEach, describe, expect, it } from 'vitest'
import { tileFixture } from '../../test/dashboard-fixture'
import { useDashboardStore } from './dashboard'
import { LAST_PLACE_KEY, PLACES_KEY, readLastPlace, readPlaces, usePlacesStore } from './places'

const place = (id: number, name = `Place ${id}`): SavedPlace => ({
  id,
  names: { pl: name },
  admin1: null,
  country: 'Polska',
  latitude: 50,
  longitude: 20
})

const stored = () => JSON.parse(localStorage.getItem(PLACES_KEY) ?? 'null') as unknown

beforeEach(() => {
  localStorage.clear()
  setActivePinia(createPinia())
})

describe('usePlacesStore', () => {
  it('adds up to 20 places, once each, in the order added', () => {
    const places = usePlacesStore()
    for (let id = 1; id <= MAX_SAVED_PLACES; id++) expect(places.add(place(id))).toBe('added')
    expect(places.add(place(21))).toBe('full')
    expect(places.add(place(5))).toBe('exists')
    expect(places.places.map((p) => p.id)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
    expect(stored()).toHaveLength(20)
  })

  it('says a place already on the list exists, even when the list is full', () => {
    const places = usePlacesStore()
    for (let id = 1; id <= MAX_SAVED_PLACES; id++) places.add(place(id))
    expect(places.add(place(1))).toBe('exists')
  })

  it('removes a place and tells whether one is saved', () => {
    const places = usePlacesStore()
    places.add(place(1))
    places.add(place(2))
    expect(places.has(1)).toBe(true)
    places.remove(1)
    expect(places.has(1)).toBe(false)
    expect(places.places.map((p) => p.id)).toEqual([2])
  })

  it('learns a name in the other language for the saved and the last place', () => {
    const places = usePlacesStore()
    places.add(place(1, 'Kraków'))
    places.remember({
      slug: '1-krakow',
      id: 1,
      lang: 'pl',
      name: 'Kraków',
      latitude: 50,
      longitude: 20
    })
    places.setName(1, 'en', 'Krakow')
    expect(places.places[0]!.names).toEqual({ pl: 'Kraków', en: 'Krakow' })
    expect(places.lastPlace?.names).toEqual({ pl: 'Kraków', en: 'Krakow' })
    expect(JSON.parse(localStorage.getItem(LAST_PLACE_KEY)!)).toMatchObject({
      names: { pl: 'Kraków', en: 'Krakow' }
    })
    // An empty name is not a name.
    places.setName(1, 'en', '')
    expect(places.places[0]!.names.en).toBe('Krakow')
  })

  it('moves a saved place to where it is now', () => {
    const places = usePlacesStore()
    places.add(place(1))
    places.add(place(2))
    const other = places.places[1]
    const now = { latitude: 49.3, longitude: 19.95 }
    places.remember({ slug: '1-a', id: 1, lang: 'pl', name: 'A', ...now })
    expect(places.places[0]).toMatchObject(now)
    expect(places.places[1]).toEqual(other)
  })

  it('tells the tiles of a place its name and where it is now', () => {
    const [places, dashboard] = [usePlacesStore(), useDashboardStore()]
    dashboard.add(tileFixture('now', 1))
    dashboard.add(tileFixture('air', 2))
    const now = { latitude: 49.3, longitude: 19.95 }
    places.remember({ slug: '1-a', id: 1, lang: 'en', name: 'A', ...now })
    const names = { pl: 'Miejsce 1', en: 'A' }
    expect(dashboard.tiles?.[0]?.place).toMatchObject({ names, ...now })
    expect(dashboard.tiles?.[1]).toEqual(tileFixture('air', 2))
    expect(places.places).toEqual([])
  })

  it('writes no list for a visit to a place that is not saved', () => {
    const places = usePlacesStore()
    places.remember({ slug: '1-a', id: 1, lang: 'pl', name: 'A', latitude: 1, longitude: 2 })
    expect(localStorage.getItem(PLACES_KEY)).toBeNull()
  })

  it('keeps no name for a place gone meanwhile, and none across places', () => {
    const places = usePlacesStore()
    places.remember({ slug: '1-a', id: 1, lang: 'pl', name: 'A', latitude: 1, longitude: 2 })
    places.remember({ slug: '2-b', id: 2, lang: 'en', name: 'B', latitude: 1, longitude: 2 })
    expect(places.lastPlace?.names).toEqual({ en: 'B' })
    // A late answer for a place no longer saved nor viewed last.
    places.setName(1, 'en', 'A late')
    expect(places.places).toEqual([])
    expect(places.lastPlace?.names).toEqual({ en: 'B' })
  })

  it('reads the list saved by another visit', () => {
    localStorage.setItem(PLACES_KEY, JSON.stringify([place(7)]))
    expect(usePlacesStore().places.map((p) => p.id)).toEqual([7])
  })

  it('keeps working when storage is broken', () => {
    localStorage.setItem(PLACES_KEY, '{not json')
    localStorage.setItem(LAST_PLACE_KEY, '"text"')
    const places = usePlacesStore()
    expect(places.places).toEqual([])
    expect(places.lastPlace).toBeNull()
    expect(places.add(place(1))).toBe('added')
  })
})

describe('readPlaces', () => {
  it('keeps the first 20 of 25 valid places', () => {
    const list = Array.from({ length: 25 }, (_, i) => place(i + 1))
    expect(readPlaces(list).map((p) => p.id)).toEqual(Array.from({ length: 20 }, (_, i) => i + 1))
  })

  it('gives an empty list for something that is not a list', () => {
    expect(readPlaces({ 0: place(1) })).toEqual([])
    expect(readPlaces(null)).toEqual([])
    expect(readPlaces('[]')).toEqual([])
  })

  it('skips bad entries and repeats, and keeps the rest', () => {
    const { id: _, ...noId } = place(1)
    void _
    expect(
      readPlaces([
        noId,
        place(2),
        { ...place(3), names: {} },
        { ...place(4), latitude: 91 },
        { ...place(5), id: 1.5 },
        { ...place(6), admin1: 7 },
        'Kraków',
        place(2, 'Again'),
        { ...place(8), names: { pl: 'Gdańsk', de: 'Danzig' } }
      ])
    ).toEqual([place(2), { ...place(8), names: { pl: 'Gdańsk' } }])
  })
})

describe('readLastPlace', () => {
  it('accepts a place and a position, and rejects the old format', () => {
    const last = { slug: '1-a', id: 1, names: { en: 'A' }, latitude: 1, longitude: 2 }
    expect(readLastPlace(last)).toEqual(last)
    const here = { ...last, slug: '@1,2', id: null, names: {} }
    expect(readLastPlace(here)).toEqual(here)
    // Only a position can be somebody else's.
    expect(readLastPlace({ ...here, own: false })).toEqual({ ...here, own: false })
    expect(readLastPlace({ ...here, own: 'x' })).toEqual(here)
    expect(readLastPlace({ ...last, own: false })).toEqual(last)
    expect(readLastPlace({ slug: '1-a', name: 'A' })).toBeNull()
    expect(readLastPlace([])).toBeNull()
  })

  it('rejects an address that leads elsewhere, and a place without a name', () => {
    const last = { slug: '1-a', id: 1, names: { en: 'A' }, latitude: 1, longitude: 2 }
    expect(readLastPlace({ ...last, slug: 'oops' })).toBeNull()
    expect(readLastPlace({ ...last, slug: '2-b' })).toBeNull()
    expect(readLastPlace({ ...last, slug: '@1,2' })).toBeNull()
    expect(readLastPlace({ ...last, id: null })).toBeNull()
    expect(readLastPlace({ ...last, names: {} })).toBeNull()
    const here = { slug: '@1,2', id: null, names: {}, latitude: 1, longitude: 2 }
    expect(readLastPlace({ ...here, latitude: 50 })).toBeNull()
    expect(readLastPlace({ ...here, longitude: 20 })).toBeNull()
  })
})
