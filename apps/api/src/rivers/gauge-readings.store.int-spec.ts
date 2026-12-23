import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { clearTables, openTestDb, type TestDb } from '../../test/int-db.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import { GaugeReadingsStore } from './gauge-readings.store.js'

const at = (time: string) => new Date(`2026-12-23T${time}:00Z`)
const mielec = (time: string, level: number) => ({
  gaugeId: '150210120',
  measuredAt: at(time),
  level
})
const all = () => store.between(at('00:00'), at('23:59'))

let testDb: TestDb
let store: GaugeReadingsStore
beforeAll(async () => {
  testDb = await openTestDb()
  store = new GaugeReadingsStore(testDb.db)
})
afterAll(() => testDb.close())
beforeEach(() => clearTables(testDb.db, 'gauge_readings'))

describe('GaugeReadingsStore against MariaDB', () => {
  it('reads the readings of a time, both ends included', async () => {
    const zero = { ...mielec('11:00', -12), gaugeId: '149180020' }
    await store.save([mielec('10:00', 230), mielec('11:00', 231), zero, mielec('12:00', 232)])
    const rows = await store.between(at('11:00'), at('12:00'))
    expect(rows).toHaveLength(3)
    expect(rows).toEqual(expect.arrayContaining([mielec('11:00', 231), zero, mielec('12:00', 232)]))
  })

  it('keeps one reading of a gauge for a time, the last one saved', async () => {
    await store.save([mielec('10:00', 230)])
    await store.save([mielec('10:00', 240), mielec('11:00', 231)])
    expect((await all()).map(({ level }) => level)).toEqual([240, 231])
  })

  it('saves every gauge at once, and nothing', async () => {
    const many = Array.from({ length: 900 }, (_, i) => ({ ...mielec('10:00', i), gaugeId: `${i}` }))
    await store.save(many)
    await store.save([])
    expect(await all()).toHaveLength(900)
  })

  it('deletes only what is older', async () => {
    await store.save([mielec('09:59', 1), mielec('10:00', 2)])
    await store.deleteBefore(at('10:00'))
    expect(await all()).toEqual([mielec('10:00', 2)])
  })

  it('turns a failure into a StorageUnavailableError', async () => {
    await expect(store.save([mielec('10:00', 99_999)])).rejects.toThrow(StorageUnavailableError)
  })
})
