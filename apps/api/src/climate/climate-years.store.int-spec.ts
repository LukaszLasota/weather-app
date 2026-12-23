import type { ClimateYear } from '@weatherhub/shared'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearTables, openTestDb, type TestDb } from '../../test/int-db.js'
import { ClimateYearsStore } from './climate-years.store.js'

const year = (year: number, mean = 8.41): ClimateYear => ({
  year,
  mean,
  warmest: { value: 34.3, date: `${year}-07-20` },
  coldest: { value: -25.1, date: `${year}-01-10` },
  wettest: { value: 61.4, date: `${year}-08-02` },
  precipitation: 612.3
})
const krakow = { latitude: 50, longitude: 20 }
const gdansk = { latitude: 54.25, longitude: 18.75 }

let testDb: TestDb
let store: ClimateYearsStore
beforeAll(async () => {
  testDb = await openTestDb()
  store = new ClimateYearsStore(testDb.db)
})
afterAll(() => testDb.close())
beforeEach(() => clearTables(testDb.db, 'climate_years'))

describe('ClimateYearsStore against MariaDB', () => {
  it('has the years there are of every cell', async () => {
    await store.save(krakow, [year(1946), year(1945)])
    await store.save(gdansk, [year(1940)])
    // The keys are those the service asks by, without the zeros of the column.
    expect(await store.yearsByCell()).toEqual(
      new Map([
        ['50:20', [1945, 1946]],
        ['54.25:18.75', [1940]]
      ])
    )
  })

  it('has the years of a cell, the oldest first, and of no other cell', async () => {
    await store.save(krakow, [year(1945), year(1946)])
    await store.save(krakow, [year(1940)])
    await store.save(gdansk, [year(1950)])
    expect(await store.years(krakow)).toEqual([year(1940), year(1945), year(1946)])
    expect(await store.years(gdansk)).toEqual([year(1950)])
    expect(await store.years({ latitude: 50.25, longitude: 20 })).toEqual([])
  })

  it('replaces a year saved again, and takes no years for nothing to do', async () => {
    await store.save(krakow, [year(1940)])
    await store.save(krakow, [year(1940, 9.02)])
    await store.save(krakow, [])
    expect(await store.years(krakow)).toEqual([year(1940, 9.02)])
  })

  it('leaves out a row that does not parse, so the fill gets the year again', async () => {
    await store.save(krakow, [year(1940), year(1941)])
    await testDb.db.execute(sql`UPDATE climate_years SET stats = '{"year":1940}' WHERE year = 1940`)
    expect(await store.years(krakow)).toEqual([year(1941)])
  })
})
