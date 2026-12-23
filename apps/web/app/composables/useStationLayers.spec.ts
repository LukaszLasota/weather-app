import { mountSuspended } from '@nuxt/test-utils/runtime'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { airStationsFixture, riversFixture } from '../../test/map-layers-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import { DATA_REFRESH_MS, DATA_TICK_MS } from './useApiData'
import { useAirLayer, useRiversLayer } from './useStationLayers'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

const NOW = Date.parse('2026-12-23T12:00:00Z')
const MINUTE = 60_000

beforeEach(() => vi.useFakeTimers({ now: NOW }))
afterEach(() => {
  vi.useRealTimers()
  vi.mocked(apiGet).mockReset()
})

/** A layer as a page left open shows it. */
async function shown(use: typeof useAirLayer | typeof useRiversLayer) {
  let layer!: ReturnType<typeof useAirLayer> | ReturnType<typeof useRiversLayer>
  const wrapper = await mountSuspended(
    defineComponent({
      setup() {
        layer = use(
          () => true,
          () => null
        )
        return () => h('div')
      }
    })
  )
  await vi.advanceTimersByTimeAsync(0)
  await nextTick()
  const values = () => layer.rows.value.map(({ id, tone }) => [id, tone])
  return { wrapper, layer, values }
}

describe('the layers of stations', () => {
  it.each([
    // The readings are from an hour before the answer in the fixture of the air, and
    // hold for four hours; those of the rivers for three.
    ['air', useAirLayer, airStationsFixture, 230, 235],
    ['rivers', useRiversLayer, riversFixture, 170, 175]
  ] as const)('show no reading too old while newer ones cannot be had: %s', async (...given) => {
    const [, use, fixture, before, after] = given
    const answer = structuredClone(fixture(NOW))
    const stations = 'gauges' in answer ? answer.gauges : answer.stations
    const at = (minutes: number) => new Date(NOW - minutes * MINUTE).toISOString()
    // One falls over the limit with the next look, the other one does not.
    stations[0]!.reading!.measuredAt = at(after)
    stations[1]!.reading!.measuredAt = at(before - 10)
    vi.mocked(apiGet).mockResolvedValueOnce(answer)
    vi.mocked(apiGet).mockRejectedValue(new ApiFailure('unavailable'))
    const { wrapper, layer, values } = await shown(use)
    const [first, second] = stations.map(({ id }) => String(id))
    expect(Object.fromEntries(values())[first!]).not.toBe('none')
    await vi.advanceTimersByTimeAsync(DATA_REFRESH_MS + DATA_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(Object.fromEntries(values())[first!]).toBe('none')
    expect(Object.fromEntries(values())[second!]).not.toBe('none')
    expect(layer.staleSince.value).toBe(answer.fetchedAt)
    // With the last reading the layer goes: nothing on it is of now.
    await vi.advanceTimersByTimeAsync(20 * MINUTE)
    expect([layer.status.value, values()]).toEqual(['error', []])
    wrapper.unmount()
  })

  it.each([
    ['air', useAirLayer, airStationsFixture],
    ['rivers', useRiversLayer, riversFixture]
  ] as const)('stay as long as their readings hold, not less: %s', async (_, use, fixture) => {
    vi.mocked(apiGet).mockResolvedValueOnce(fixture(NOW))
    vi.mocked(apiGet).mockRejectedValue(new ApiFailure('network'))
    const { wrapper, layer, values } = await shown(use)
    const before = values()
    await vi.advanceTimersByTimeAsync(130 * MINUTE)
    expect(values()).toEqual(before)
    expect(layer.status.value).toBe('ready')
    wrapper.unmount()
  })
})
