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

  const { model, station } = airFixture()
  it.each<[string, AirResponse, number]>([
    ['the hour of the model', { model, station }, Date.parse(model!.time)],
    [
      'the measurement without the model',
      { model: null, station },
      Date.parse(station!.reading!.measuredAt)
    ]
  ])('keeps it for three hours from %s while the API is down', async (_, answer, from) => {
    vi.mocked(apiGet).mockResolvedValueOnce(answer).mockRejectedValue(new ApiFailure('unavailable'))
    const { air, status, stale, wrapper } = page()
    await vi.advanceTimersByTimeAsync(0)
    expect(stale.value).toBe(false)
    // It asks every ten minutes, so it lets go at most that long after.
    await vi.advanceTimersByTimeAsync(from + 3 * HOUR - 60_000 - Date.now())
    expect([status.value, stale.value, air.value]).toEqual(['ready', true, answer])
    await vi.advanceTimersByTimeAsync(12 * 60_000)
    expect([status.value, air.value]).toEqual(['error', null])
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
