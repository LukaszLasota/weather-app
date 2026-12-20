import type { ClimateNormal } from '@weatherhub/shared'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearTables, openTestDb, type TestDb } from '../../test/int-db.js'
import { geoPlaces } from '../db/schema.js'
import { ClimateNormalsStore } from './climate-normals.store.js'
import { cellsToFill } from './fill.js'
import { MONTH_DAYS } from './normals.js'

let testDb: TestDb
beforeAll(async () => {
  testDb = await openTestDb()
})
afterAll(() => testDb.close())
beforeEach(() => clearTables(testDb.db, 'geo_places', 'climate_normals'))

const place = (
  id: number,
  latitude: number,
  longitude: number,
  population: number,
  country = 'PL'
) => ({
  id,
  shownId: id,
  name: `Place ${id}`,
  countryCode: country,
  latitude,
  longitude,
  population
})

const normal: ClimateNormal = {
  temperatureMax: { mean: 2, p10: -3, p90: 7, record: 14, recordYear: 2014 },
  temperatureMin: { mean: -3, p10: -10, p90: 1, record: -21, recordYear: 1969 },
  temperatureMean: { mean: 0, p10: -6, p90: 4 },
  precipitation: { mean: 1.4, p90: 4.2, wetShare: 0.34, record: 18, recordYear: 1981 },
  snowfall: { mean: 0.8, record: 12, recordYear: 2010 }
}

describe('cellsToFill against MariaDB', () => {
  it('lists the ERA5 cells of Polish places by their largest place, without the done ones', async () => {
    await testDb.db.insert(geoPlaces).values([
      place(1, 50.06, 19.94, 800_000), // Kraków: cell 50/20
      place(2, 52.23, 21.01, 1_800_000), // Warszawa: 52.25/21
      place(3, 50.01, 20.05, 2_000), // a village in Kraków's cell
      place(4, 54.35, 18.65, 480_000), // Gdańsk: 54.25/18.75
      place(5, 53.13, 23.16, 300_000), // Białystok: 53.25/23.25
      place(6, 48.85, 2.35, 2_100_000, 'FR') // Paris: not Polish
    ])
    await new ClimateNormalsStore(testDb.db).write(
      'era5',
      { latitude: 54.25, longitude: 18.75 },
      new Map(MONTH_DAYS.map((day) => [day, normal]))
    )
    // A stand-in from NASA POWER does not count as done.
    await new ClimateNormalsStore(testDb.db).write(
      'power',
      { latitude: 53, longitude: 23.125 },
      new Map(MONTH_DAYS.map((day) => [day, normal]))
    )
    expect(await cellsToFill(testDb.db)).toEqual([
      { latitude: 52.25, longitude: 21 },
      { latitude: 50, longitude: 20 },
      { latitude: 53.25, longitude: 23.25 }
    ])
  })

  it('has no list while no place has a population (the import failed)', async () => {
    await testDb.db.insert(geoPlaces).values([place(1, 50.06, 19.94, 0), place(2, 52.23, 21.01, 0)])
    expect(await cellsToFill(testDb.db)).toBeNull()
  })
})
