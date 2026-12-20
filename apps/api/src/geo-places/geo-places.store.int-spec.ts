import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearTables, openTestDb, type TestDb } from '../../test/int-db.js'
import { geoPlaces } from '../db/schema.js'
import { GeoPlacesStore } from './geo-places.store.js'

let testDb: TestDb
let store: GeoPlacesStore
beforeAll(async () => {
  testDb = await openTestDb()
  store = new GeoPlacesStore(testDb.db)
})
afterAll(() => testDb.close())
beforeEach(async () => {
  await clearTables(testDb.db, 'geo_places')
  const row = (id: number, name: string, latitude: number, longitude: number, shownId = id) => ({
    id,
    shownId,
    name,
    countryCode: 'PL',
    latitude,
    longitude
  })
  await testDb.db.insert(geoPlaces).values([
    row(3094802, 'Kraków', 50.06143, 19.93658),
    // A part of Kraków, named after the city.
    row(8425910, 'Stare Miasto', 50.06118, 19.93733, 3094802),
    row(3085156, 'Skawina', 49.97511, 19.82877),
    // Fiji, on both sides of the 180° meridian.
    row(2198148, 'East', -16.5, 179.99),
    row(2198149, 'West', -16.5, -179.97)
  ])
})

describe('GeoPlacesStore against MariaDB', () => {
  it('finds the nearest place within 5 km', async () => {
    expect(await store.nearest(50.06, 19.94)).toBe(3094802)
    expect(await store.nearest(49.98, 19.83)).toBe(3085156)
  })

  it('gives the city for a point nearest to one of its parts', async () => {
    expect(await store.nearest(50.0612, 19.9375)).toBe(3094802)
  })

  it('finds nothing farther than 5 km', async () => {
    // Halfway between Kraków and Skawina: about 6 km from each.
    expect(await store.nearest(50.018, 19.883)).toBeNull()
    expect(await store.nearest(0, 0)).toBeNull()
  })

  it('looks across the 180° meridian', async () => {
    // From the east side, the place just west of the meridian is nearer.
    expect(await store.nearest(-16.5, -179.995)).toBe(2198148)
    expect(await store.nearest(-16.5, 179.999)).toBe(2198148)
    expect(await store.nearest(-16.5, -179.975)).toBe(2198149)
  })
})
