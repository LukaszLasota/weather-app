import { Logger } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BudgetExhaustedError, type BudgetService } from '../budget/budget.service.js'
import { UpstreamError, type OpenMeteoClient } from '../open-meteo/open-meteo.client.js'
import type { ClimateNormalsStore } from './climate-normals.store.js'
import {
  CELL_COST,
  ClimatePreparer,
  ClimateQuota,
  FAILURE_PAUSE_MS,
  MAX_QUEUED,
  archiveChunks
} from './climate-preparer.js'
import { type DailyValues, MONTH_DAYS, seriesRange } from './normals.js'

const NOW = Date.parse('2026-12-20T10:00:00.000Z')
const END_OF_DAY = '2026-12-21T00:00:00.000Z'
const krakow = { latitude: 50, longitude: 20 }
const gdansk = { latitude: 54.25, longitude: 18.75 }

function days(start: string, end: string): DailyValues[] {
  const out: DailyValues[] = []
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86_400_000)
    out.push({
      date: new Date(t).toISOString().slice(0, 10),
      temperatureMax: 5,
      temperatureMin: -1,
      temperatureMean: 2,
      precipitation: 1,
      snowfall: 0
    })
  return out
}

let now: number
let archiveDaily: ReturnType<typeof vi.fn<OpenMeteoClient['archiveDaily']>>
let write: ReturnType<typeof vi.fn<ClimateNormalsStore['write']>>
let read: ReturnType<typeof vi.fn<ClimateNormalsStore['read']>>
let dayUsed: number
let hourUsed: number
let sleep: ReturnType<typeof vi.fn<(ms: number) => Promise<void>>>
let preparer: ClimatePreparer

beforeEach(() => {
  now = NOW
  dayUsed = 36
  hourUsed = 10
  read = vi.fn<ClimateNormalsStore['read']>(() => Promise.resolve(null))
  archiveDaily = vi.fn<OpenMeteoClient['archiveDaily']>((_lat, _lon, start, end) =>
    Promise.resolve(days(start, end))
  )
  write = vi.fn<ClimateNormalsStore['write']>(() => Promise.resolve())
  sleep = vi.fn((ms: number) => {
    now += ms
    return Promise.resolve()
  })
  const budget = {
    usage: () =>
      Promise.resolve({
        windows: { day: { used: dayUsed, limit: 5000 }, hour: { used: hourUsed, limit: 2500 } },
        blockedUntil: null
      })
  }
  preparer = new ClimatePreparer(
    { archiveDaily } as unknown as OpenMeteoClient,
    { write, read } as unknown as ClimateNormalsStore,
    budget as unknown as BudgetService,
    new ClimateQuota(undefined, () => now),
    () => now,
    sleep
  )
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
})
afterEach(() => vi.restoreAllMocks())

describe('archiveChunks', () => {
  it('covers the series range in six parts of five years, without gaps', () => {
    const chunks = archiveChunks()
    expect(chunks).toHaveLength(6)
    expect(chunks[0]).toEqual({ start: seriesRange().start, end: '1995-12-31' })
    expect(chunks[1]!.start).toBe('1996-01-01')
    expect(chunks.at(-1)).toEqual({ start: '2016-01-01', end: seriesRange().end })
    expect(CELL_COST).toBeGreaterThan(390)
    expect(CELL_COST).toBeLessThan(395)
  })
})

// Cases work out the normals of 366 calendar days from 30 years; under
// coverage, beside the web tests, one passed the default 5 s.
describe('ClimatePreparer', { timeout: 20_000 }, () => {
  it('fetches every chunk and writes the normals of all calendar days', async () => {
    expect(preparer.request(krakow, '1.1.1.1')).toEqual({ status: 'preparing' })
    // Asked again while it runs: still preparing, no second job.
    expect(preparer.request(krakow, '2.2.2.2')).toEqual({ status: 'preparing' })
    expect(preparer.size).toBe(1)
    await preparer.idle()
    expect(archiveDaily).toHaveBeenCalledTimes(6)
    expect(archiveDaily.mock.calls[0]!.slice(0, 4)).toEqual([50, 20, '1990-12-25', '1995-12-31'])
    expect(write).toHaveBeenCalledTimes(1)
    const [source, cell, normals] = write.mock.calls[0]!
    expect(source).toBe('era5')
    expect(cell).toEqual(krakow)
    expect([...normals.keys()]).toEqual(MONTH_DAYS)
    expect(preparer.size).toBe(0)
  })

  it('prepares queued cells one after another', async () => {
    preparer.request(krakow, '1.1.1.1')
    preparer.request(gdansk, '1.1.1.1')
    await preparer.idle()
    expect(write.mock.calls.map(([, cell]) => cell)).toEqual([krakow, gdansk])
    // A cell asked for after the queue emptied starts a new run.
    preparer.request({ latitude: 52.25, longitude: 21 }, '3.3.3.3')
    await preparer.idle()
    expect(write).toHaveBeenCalledTimes(3)
  })

  it('waits for a full minute or hour, then goes on', async () => {
    archiveDaily.mockRejectedValueOnce(
      new BudgetExhaustedError(new Date('2026-12-20T10:01:00.000Z'))
    )
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    expect(sleep).toHaveBeenCalledWith(60_000)
    expect(archiveDaily).toHaveBeenCalledTimes(7)
    expect(write).toHaveBeenCalledTimes(1)
  })

  it('stops for the day when the share would not hold a whole cell', async () => {
    dayUsed = 4000 - CELL_COST + 1
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    expect(archiveDaily).not.toHaveBeenCalled()
    expect(preparer.request(gdansk, '1.1.1.1')).toEqual({
      status: 'unavailable',
      retryAt: new Date(END_OF_DAY)
    })
  })

  it('drops the queue when the day share runs out midway', async () => {
    archiveDaily
      .mockImplementationOnce((_a, _b, start, end) => Promise.resolve(days(start, end)))
      .mockRejectedValueOnce(new BudgetExhaustedError(new Date(END_OF_DAY)))
    preparer.request(krakow, '1.1.1.1')
    preparer.request(gdansk, '1.1.1.1')
    await preparer.idle()
    expect(write).not.toHaveBeenCalled()
    expect(preparer.size).toBe(0)
    expect(preparer.request(krakow, '1.1.1.1')).toMatchObject({ status: 'unavailable' })
    now = Date.parse(END_OF_DAY)
    expect(preparer.request(krakow, '1.1.1.1')).toEqual({ status: 'preparing' })
  })

  it('waits no more than a few minutes for a cell in all', async () => {
    // The minute keeps being full: every chunk waits 60 s.
    archiveDaily.mockImplementation(() =>
      Promise.reject(new BudgetExhaustedError(new Date(now + 60_000)))
    )
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    expect(sleep).toHaveBeenCalledTimes(5)
    expect(preparer.request(gdansk, '1.1.1.1')).toMatchObject({ status: 'unavailable' })
  })

  it('closes the queue for a full hour instead of waiting for it', async () => {
    hourUsed = 1500 - CELL_COST + 1
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    expect(archiveDaily).not.toHaveBeenCalled()
    expect(preparer.request(gdansk, '1.1.1.1')).toEqual({
      status: 'unavailable',
      retryAt: new Date('2026-12-20T11:00:00.000Z')
    })

    hourUsed = 10
    now = Date.parse('2026-12-20T11:00:00.000Z')
    archiveDaily.mockRejectedValueOnce(
      new BudgetExhaustedError(new Date('2026-12-20T12:00:00.000Z'))
    )
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    expect(sleep).not.toHaveBeenCalled()
    expect(preparer.request(gdansk, '1.1.1.1')).toEqual({
      status: 'unavailable',
      retryAt: new Date('2026-12-20T12:00:00.000Z')
    })
  })

  it('tries a failed call or write once more before giving up', async () => {
    archiveDaily.mockRejectedValueOnce(new UpstreamError('unavailable'))
    write.mockRejectedValueOnce(new Error('timeout'))
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    expect(archiveDaily).toHaveBeenCalledTimes(7)
    expect(write).toHaveBeenCalledTimes(2)
    expect(preparer.request(krakow, '1.1.1.1')).toEqual({ status: 'preparing' })
  })

  it('skips a cell whose normals were written meanwhile, checking every day', async () => {
    read.mockResolvedValueOnce(new Map())
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    expect(archiveDaily).not.toHaveBeenCalled()
    expect(write).not.toHaveBeenCalled()
    expect(read).toHaveBeenCalledWith('era5', krakow, MONTH_DAYS)
  })

  it('pauses a cell that failed, then lets it be tried again', async () => {
    archiveDaily
      .mockRejectedValueOnce(new UpstreamError('unavailable'))
      .mockRejectedValueOnce(new UpstreamError('unavailable'))
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    expect(write).not.toHaveBeenCalled()
    // The retry waited 5 s.
    expect(preparer.request(krakow, '1.1.1.1')).toEqual({
      status: 'unavailable',
      retryAt: new Date(NOW + 5_000 + FAILURE_PAUSE_MS)
    })
    // Other cells are not held up.
    expect(preparer.request(gdansk, '1.1.1.1')).toEqual({ status: 'preparing' })
    await preparer.idle()
    now += FAILURE_PAUSE_MS
    expect(preparer.request(krakow, '1.1.1.1')).toEqual({ status: 'preparing' })
    await preparer.idle()
    expect(write).toHaveBeenCalledTimes(2)
  })

  it('forgets pauses that have ended', async () => {
    archiveDaily.mockRejectedValue(new UpstreamError('unavailable'))
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    expect(preparer.pausedCount).toBe(1)
    now += FAILURE_PAUSE_MS + 60_000
    archiveDaily.mockReturnValue(new Promise(() => {}))
    preparer.request(gdansk, '2.2.2.2')
    expect(preparer.pausedCount).toBe(0)
  })

  it('keeps a pause that has not ended through a sweep', async () => {
    archiveDaily.mockRejectedValue(new UpstreamError('unavailable'))
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    now += FAILURE_PAUSE_MS / 2
    preparer.request(gdansk, '1.1.1.1')
    await preparer.idle()
    expect(preparer.pausedCount).toBe(2)
    // Kraków's pause has ended, Gdańsk's has not.
    now += FAILURE_PAUSE_MS / 2 + 10_000
    preparer.request({ latitude: 1, longitude: 1 }, '3.3.3.3')
    expect(preparer.pausedCount).toBe(1)
    expect(preparer.request(gdansk, '4.4.4.4')).toMatchObject({ status: 'unavailable' })
  })

  it('tries a failed read of the store once more, then pauses the cell', async () => {
    read.mockRejectedValueOnce(new Error('timeout'))
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    expect(write).toHaveBeenCalledTimes(1)
    read.mockRejectedValue(new Error('timeout'))
    preparer.request(gdansk, '1.1.1.1')
    await preparer.idle()
    expect(write).toHaveBeenCalledTimes(1)
    expect(preparer.request(gdansk, '1.1.1.1')).toMatchObject({ status: 'unavailable' })
  })

  it('pauses a cell whose rows could not be written', async () => {
    write.mockRejectedValue(new Error('db down'))
    preparer.request(krakow, '1.1.1.1')
    await preparer.idle()
    expect(preparer.request(krakow, '1.1.1.1')).toMatchObject({ status: 'unavailable' })
  })

  it('holds a client to its quota of new cells, not to cells already queued', () => {
    // Held up so the queue does not empty.
    archiveDaily.mockReturnValue(new Promise(() => {}))
    preparer.request({ latitude: 1, longitude: 1 }, '1.1.1.1')
    preparer.request({ latitude: 2, longitude: 2 }, '1.1.1.1')
    expect(preparer.request({ latitude: 3, longitude: 3 }, '1.1.1.1')).toEqual({
      status: 'unavailable',
      retryAt: new Date('2026-12-20T10:01:00.000Z')
    })
    expect(preparer.request({ latitude: 2, longitude: 2 }, '1.1.1.1')).toEqual({
      status: 'preparing'
    })
    expect(preparer.request({ latitude: 3, longitude: 3 }, '9.9.9.9')).toEqual({
      status: 'preparing'
    })
  })

  it('refuses new cells while the queue is full', () => {
    archiveDaily.mockReturnValue(new Promise(() => {}))
    for (let i = 0; i < MAX_QUEUED; i++)
      expect(preparer.request({ latitude: i, longitude: 0 }, `10.0.0.${i}`)).toEqual({
        status: 'preparing'
      })
    expect(preparer.request({ latitude: 50, longitude: 0 }, '10.0.1.1')).toMatchObject({
      status: 'unavailable'
    })
  })
})
