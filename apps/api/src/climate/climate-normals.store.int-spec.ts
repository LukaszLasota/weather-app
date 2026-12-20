import type { ClimateNormal } from '@weatherhub/shared'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearTables, openTestDb, type TestDb } from '../../test/int-db.js'
import { ClimateNormalsStore } from './climate-normals.store.js'
import { MONTH_DAYS } from './normals.js'

const normal = (max: number): ClimateNormal => ({
  temperatureMax: { mean: max, p10: max - 5, p90: max + 5, record: max + 12, recordYear: 2014 },
  temperatureMin: { mean: -3, p10: -10, p90: 1, record: -21.4, recordYear: 1969 },
  temperatureMean: { mean: 0, p10: -6, p90: 4 },
  precipitation: { mean: 1.4, p90: 4.2, wetShare: 0.34, record: 18.2, recordYear: 1981 },
  snowfall: { mean: 0.8, record: 12.6, recordYear: 2010 }
})
const all = (max: number) => new Map(MONTH_DAYS.map((day) => [day, normal(max)]))

const krakow = { latitude: 50, longitude: 20 }
const fiji = { latitude: -16.5, longitude: -179.75 }

let testDb: TestDb
let store: ClimateNormalsStore
beforeAll(async () => {
  testDb = await openTestDb()
  store = new ClimateNormalsStore(testDb.db)
})
afterAll(() => testDb.close())
beforeEach(() => clearTables(testDb.db, 'climate_normals'))

describe('ClimateNormalsStore against MariaDB', () => {
  it('reads the days asked for, across the turn of the year', async () => {
    await store.write('era5', krakow, all(2))
    await store.write('era5', fiji, all(30))
    const days = ['12-31', '01-01', '02-29']
    const normals = await store.read('era5', krakow, days)
    expect([...normals!.keys()].sort()).toEqual(['01-01', '02-29', '12-31'])
    expect(normals!.get('01-01')).toEqual(normal(2))
    expect((await store.read('era5', fiji, days))!.get('12-31')!.temperatureMax.mean).toBe(30)
  })

  it('has no normals for a cell never written', async () => {
    expect(await store.read('era5', krakow, ['06-15'])).toBeNull()
  })

  it('replaces a cell written again', async () => {
    await store.write('era5', krakow, all(2))
    await store.write('era5', krakow, all(7))
    expect((await store.read('era5', krakow, ['06-15']))!.get('06-15')!.temperatureMax.mean).toBe(7)
    const [rows] = await testDb.db.execute(sql`SELECT COUNT(*) AS n FROM climate_normals`)
    expect(rows).toEqual([{ n: 366 }])
  })

  it('refuses normals without every calendar day', async () => {
    const some = all(2)
    some.delete('02-29')
    await expect(store.write('era5', krakow, some)).rejects.toThrow(/lack 1 calendar day/)
    expect(await store.read('era5', krakow, ['06-15'])).toBeNull()
  })

  it('treats a row that does not parse as no normals', async () => {
    await store.write('era5', krakow, all(2))
    await testDb.db.execute(
      sql`UPDATE climate_normals SET stats = '{"old": true}' WHERE month_day = '06-15'`
    )
    expect(await store.read('era5', krakow, ['06-14', '06-15'])).toBeNull()
    expect(await store.read('era5', krakow, ['06-14'])).not.toBeNull()
  })
})
