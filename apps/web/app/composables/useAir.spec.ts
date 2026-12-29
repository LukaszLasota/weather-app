import type { AirResponse } from '@weatherhub/shared'
import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h } from 'vue'
import { AIR_NOW, airFixture } from '../../test/air-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import { useAir } from './useAir'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

const HOUR = 3_600_000

function page() {
  let state!: ReturnType<typeof useAir>
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useAir(() => ({ latitude: 38.72, longitude: -9.13 }))
        return () => h('div')
      }
    })
  )
  return { ...state, wrapper }
}

beforeEach(() => vi.useFakeTimers({ now: AIR_NOW }))
afterEach(() => {
  vi.useRealTimers()
  vi.mocked(apiGet).mockReset()
})

describe('useAir', () => {
  it('asks for the air anywhere in the world', async () => {
    vi.mocked(apiGet).mockResolvedValue(airFixture())
    const { air, status, wrapper } = page()
    await vi.advanceTimersByTimeAsync(0)
    expect(vi.mocked(apiGet).mock.calls.map(([path, query]) => [path, query])).toEqual([
      ['/api/air', { lat: 38.72, lon: -9.13 }]
    ])
    expect([status.value, air.value]).toEqual(['ready', airFixture()])
    wrapper.unmount()
  })

  const { model, hours, station } = airFixture()
  const measuredAt = Date.parse(station!.reading!.measuredAt)
  const older = {
    ...station!,
    reading: { ...station!.reading!, measuredAt: new Date(measuredAt - 2 * HOUR).toISOString() }
  }
  it.each<[string, AirResponse, number]>([
    [
      'the model, three hours from its hour',
      { model, hours, station },
      Date.parse(model!.time) + 3 * HOUR
    ],
    [
      'an older measurement, four hours from it',
      { model, hours, station: older },
      measuredAt + 2 * HOUR
    ]
  ])('keeps an answer while the API is down as long as holds %s', async (_, answer, until) => {
    vi.mocked(apiGet).mockResolvedValueOnce(answer).mockRejectedValue(new ApiFailure('unavailable'))
    const { air, status, stale, wrapper } = page()
    await vi.advanceTimersByTimeAsync(0)
    expect(stale.value).toBe(false)
    await vi.advanceTimersByTimeAsync(until - 60_000 - Date.now())
    expect([status.value, stale.value, air.value]).toEqual(['ready', true, answer])
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    expect([status.value, air.value]).toEqual(['error', null])
    wrapper.unmount()
  })

  it('asks again soon for the model that was missing', async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce({ model: null, station })
      .mockResolvedValue(airFixture())
    const { air, stale, wrapper } = page()
    await vi.advanceTimersByTimeAsync(0)
    expect(air.value!.model).toBeNull()
    // The card says it has no model: no word of anything newer.
    expect(stale.value).toBe(false)
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    expect(air.value).toEqual(airFixture())
    wrapper.unmount()
  })

  it('says it could not look for newer data, also without the model', async () => {
    vi.mocked(apiGet)
      .mockResolvedValueOnce({ model: null, station })
      .mockRejectedValue(new ApiFailure('unavailable'))
    const { air, stale, wrapper } = page()
    await vi.advanceTimersByTimeAsync(2 * 60_000)
    expect(air.value!.station).toEqual(station)
    expect(stale.value).toBe(true)
    wrapper.unmount()
  })

  it('takes an answer that is not ours for a failure', async () => {
    vi.mocked(apiGet).mockResolvedValue('<html>')
    const { air, status, wrapper } = page()
    await vi.advanceTimersByTimeAsync(0)
    expect([status.value, air.value]).toEqual(['error', null])
    wrapper.unmount()
  })
})
