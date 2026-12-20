import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearTables, openTestDb, type TestDb } from '../../test/int-db.js'
import { geoPlaces } from '../db/schema.js'
import type { GeoPlaceRow } from './geonames.js'
import { importGeoPlaces } from './import.js'

let testDb: TestDb
beforeAll(async () => {
  testDb = await openTestDb()
})
afterAll(() => testDb.close())
beforeEach(() => clearTables(testDb.db, 'geo_places'))

const place = (
  id: number,
  name = `Place ${id}`,
  city: { key: string; population: number } | null = null
): GeoPlaceRow => ({
  id,
  cityKey: city?.key ?? null,
  population: city?.population ?? 100,
  name,
  countryCode: 'PL',
  latitude: 50 + (id % 10_000) / 1e5,
  longitude: 19.5
})

async function* rows(...places: GeoPlaceRow[]) {
  for (const p of places) yield await Promise.resolve(p)
}

const names = async () =>
  (await testDb.db.select({ id: geoPlaces.id, name: geoPlaces.name }).from(geoPlaces)).sort(
    (a, b) => a.id - b.id
  )

const tables = async () => {
  const [result] = await testDb.db.execute(sql`SELECT table_name AS name
    FROM information_schema.tables
    WHERE table_schema = DATABASE() AND table_name LIKE 'geo_places%' ORDER BY table_name`)
  return (result as unknown as { name: string }[]).map((r) => r.name)
}

describe('importGeoPlaces against MariaDB', () => {
  it('loads every source, each id once, the first source winning', async () => {
    const many = Array.from({ length: 4500 }, (_, i) => place(i + 10))
    const result = await importGeoPlaces(
      testDb.db,
      [rows(place(1, 'Kraków'), ...many), rows(place(1, 'Krakow again'), place(2, 'Skawina'))],
      { minRows: 3 }
    )
    expect(result).toEqual({ status: 'imported', rows: 4502 })
    const loaded = await names()
    expect(loaded).toHaveLength(4502)
    expect(loaded.slice(0, 2)).toEqual([
      { id: 1, name: 'Kraków' },
      { id: 2, name: 'Skawina' }
    ])
    expect(await tables()).toEqual(['geo_places'])
  })

  it('names the places of a city with powiat rights after its most populous place', async () => {
    const krakow = { key: '77.1261', population: 0 }
    await importGeoPlaces(
      testDb.db,
      [
        rows(
          place(8425910, 'Stare Miasto', krakow),
          place(5, 'Skawina'),
          place(3094802, 'Kraków', { ...krakow, population: 804237 }),
          place(3100550, 'Dębniki', krakow)
        )
      ],
      { minRows: 1 }
    )
    const shown = await testDb.db
      .select({ id: geoPlaces.id, shownId: geoPlaces.shownId })
      .from(geoPlaces)
    expect(Object.fromEntries(shown.map((r) => [r.id, r.shownId]))).toEqual({
      5: 5,
      3094802: 3094802,
      8425910: 3094802,
      3100550: 3094802
    })
  })

  it('replaces the rows of an earlier import', async () => {
    await importGeoPlaces(testDb.db, [rows(place(1), place(2))], { minRows: 1 })
    await importGeoPlaces(testDb.db, [rows(place(3, 'Tarnów'))], { minRows: 1 })
    expect(await names()).toEqual([{ id: 3, name: 'Tarnów' }])
  })

  it('with ifEmpty, leaves a filled table alone and fills an empty one', async () => {
    await importGeoPlaces(testDb.db, [rows(place(1))], { minRows: 1 })
    expect(
      await importGeoPlaces(testDb.db, [rows(place(2))], { ifEmpty: true, minRows: 1 })
    ).toEqual({ status: 'skipped' })
    expect(await names()).toEqual([{ id: 1, name: 'Place 1' }])

    await clearTables(testDb.db, 'geo_places')
    expect(
      await importGeoPlaces(testDb.db, [rows(place(2))], { ifEmpty: true, minRows: 1 })
    ).toEqual({ status: 'imported', rows: 1 })
  })

  it('with ifEmpty, fills a table whose rows have no population yet', async () => {
    await importGeoPlaces(testDb.db, [rows(place(1))], { minRows: 1 })
    // As left by the deploys before the population column came.
    await testDb.db.execute(sql`UPDATE geo_places SET population = 0`)
    expect(
      await importGeoPlaces(testDb.db, [rows(place(1), place(2, 'Kraków', null))], {
        ifEmpty: true,
        minRows: 1
      })
    ).toEqual({ status: 'imported', rows: 2 })
    const stored = await testDb.db
      .select({ id: geoPlaces.id, population: geoPlaces.population })
      .from(geoPlaces)
    expect(stored.sort((a, b) => a.id - b.id)).toEqual([
      { id: 1, population: 100 },
      { id: 2, population: 100 }
    ])
  })

  it('drops the tables of a killed import, even when skipping', async () => {
    await importGeoPlaces(testDb.db, [rows(place(1))], { minRows: 1 })
    await testDb.db.execute(sql`CREATE TABLE geo_places_old LIKE geo_places`)
    await testDb.db.execute(sql`CREATE TABLE geo_places_next LIKE geo_places`)
    expect(
      await importGeoPlaces(testDb.db, [rows(place(2))], { ifEmpty: true, minRows: 1 })
    ).toEqual({ status: 'skipped' })
    const [left] = await testDb.db.execute(sql`SHOW TABLES LIKE 'geo\\_places\\_%'`)
    expect(left).toEqual([])
  })

  it('keeps the old rows when the sources give too few or fail', async () => {
    await importGeoPlaces(testDb.db, [rows(place(1))], { minRows: 1 })
    await expect(
      importGeoPlaces(testDb.db, [rows(place(2))], { minRows: 2 })
    ).rejects.toMatchObject({
      code: 'too_few_rows'
    })
    async function* broken() {
      yield await Promise.resolve(place(5))
      throw new Error('download cut')
    }
    await expect(importGeoPlaces(testDb.db, [broken()], { minRows: 1 })).rejects.toThrow(
      'download cut'
    )
    expect(await names()).toEqual([{ id: 1, name: 'Place 1' }])
    expect(await tables()).toEqual(['geo_places'])
  })
})
