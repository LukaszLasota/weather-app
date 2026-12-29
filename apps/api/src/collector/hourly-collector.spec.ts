import { Logger } from '@nestjs/common'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { SourceError } from '../http/source-error.js'
import {
  DUE_AFTER_MS,
  FIRST_TICK_MS,
  HourlyCollector,
  type HourlyTask,
  TICK_MS
} from './hourly-collector.js'

const task = (name = 'river levels') => ({
  name,
  run: vi.fn<HourlyTask['run']>(() => Promise.resolve())
})
let collector: HourlyCollector | undefined
const start = (...tasks: HourlyTask[]) => {
  collector = new HourlyCollector(tasks)
  collector.onModuleInit()
}

beforeEach(() => vi.useFakeTimers({ now: Date.parse('2026-12-23T12:00:00Z') }))
afterEach(() => {
  collector?.onApplicationShutdown()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('HourlyCollector', () => {
  it('runs a task soon after the start, then once an hour', async () => {
    const rivers = task()
    start(rivers)
    await vi.advanceTimersByTimeAsync(FIRST_TICK_MS)
    expect(rivers.run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(DUE_AFTER_MS - FIRST_TICK_MS)
    expect(rivers.run).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(TICK_MS)
    expect(rivers.run).toHaveBeenCalledTimes(2)
    await vi.advanceTimersByTimeAsync(24 * 3_600_000)
    expect(rivers.run).toHaveBeenCalledTimes(26)
  })

  it('runs a task that cannot wait at every look', async () => {
    const warnings = { ...task('notifications to send'), often: true } as const
    start(warnings)
    await vi.advanceTimersByTimeAsync(FIRST_TICK_MS)
    await vi.advanceTimersByTimeAsync(3 * TICK_MS)
    expect(warnings.run).toHaveBeenCalledTimes(4)
  })

  it('tries a failed task again at the next look, without holding up the others', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
    const [rivers, air] = [task(), task('air quality')]
    rivers.run
      .mockRejectedValueOnce(new SourceError('IMGW', 'unavailable'))
      .mockRejectedValueOnce(new TypeError('x is not a function'))
    start(rivers, air)
    await vi.advanceTimersByTimeAsync(FIRST_TICK_MS)
    expect(warn.mock.calls).toEqual([['Could not collect the river levels: IMGW unavailable']])
    await vi.advanceTimersByTimeAsync(2 * TICK_MS)
    expect(error.mock.calls).toEqual([
      ['Could not collect the river levels', expect.stringContaining('TypeError')]
    ])
    expect(rivers.run).toHaveBeenCalledTimes(3)
    expect(air.run).toHaveBeenCalledTimes(1)
  })

  it('does not start a task that is still running, and stops with the app', async () => {
    const rivers = task()
    rivers.run.mockReturnValue(new Promise(() => {}))
    start(rivers)
    await vi.advanceTimersByTimeAsync(DUE_AFTER_MS * 2)
    expect(rivers.run).toHaveBeenCalledTimes(1)
    const later = task()
    start(later)
    collector!.onApplicationShutdown()
    await vi.advanceTimersByTimeAsync(TICK_MS)
    expect(later.run).not.toHaveBeenCalled()
  })
})
