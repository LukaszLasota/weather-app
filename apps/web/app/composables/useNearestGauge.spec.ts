import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, shallowRef } from 'vue'
import { RIVERS_NOW, gaugeFixture, nearestGaugeFixture } from '../../test/rivers-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import type { Coordinates } from './useForecast'
import { useNearestGauge } from './useNearestGauge'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

const MIELEC = { latitude: 50.29, longitude: 21.42 }
const KRAKOW = { latitude: 50.06, longitude: 19.94 }
const LISBON = { latitude: 38.72, longitude: -9.13 }

function page(start: Coordinates | null) {
  const point = shallowRef(start)
  let state!: ReturnType<typeof useNearestGauge>
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useNearestGauge(() => point.value)
        return () => h('div')
      }
    })
  )
  return { ...state, point, wrapper }
}
const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
  await nextTick()
}

beforeEach(() => {
  vi.mocked(apiGet).mockResolvedValue(nearestGaugeFixture())
})
afterEach(() => vi.mocked(apiGet).mockReset())

describe('useNearestGauge', () => {
  it('asks once the place is known', async () => {
    const { gauge, status, point, wrapper } = page(null)
    await flush()
    expect(status.value).toBe('off')
    expect(apiGet).not.toHaveBeenCalled()
    let give!: (body: unknown) => void
    vi.mocked(apiGet).mockReturnValue(new Promise((resolve) => (give = resolve)))
    point.value = MIELEC
    await flush()
    expect(status.value).toBe('loading')
    give(nearestGaugeFixture())
    await flush()
    expect(status.value).toBe('ready')
    expect(gauge.value).toEqual(gaugeFixture())
    expect(vi.mocked(apiGet).mock.calls.map(([path, query]) => [path, query])).toEqual([
      ['/api/rivers/nearest', { lat: 50.29, lon: 21.42 }]
    ])
    wrapper.unmount()
  })

  it('asks for no gauge far from Poland, and forgets the last one', async () => {
    const { gauge, status, point, wrapper } = page(MIELEC)
    await flush()
    point.value = LISBON
    await flush()
    expect([status.value, gauge.value]).toEqual(['off', null])
    expect(apiGet).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('drops the answer for a place left meanwhile', async () => {
    const answers: ((body: unknown) => void)[] = []
    vi.mocked(apiGet).mockImplementation(() => new Promise((resolve) => answers.push(resolve)))
    const { gauge, status, point, wrapper } = page(MIELEC)
    await flush()
    point.value = KRAKOW
    await flush()
    answers[0]!(nearestGaugeFixture())
    await flush()
    expect([status.value, gauge.value]).toEqual(['loading', null])
    answers[1]!(nearestGaugeFixture(gaugeFixture({ name: 'Bielany' })))
    await flush()
    expect(gauge.value!.name).toBe('Bielany')
    wrapper.unmount()
  })

  it('says when IMGW does not answer', async () => {
    const { stale, wrapper } = page(MIELEC)
    await flush()
    expect(stale.value).toBe(false)
    wrapper.unmount()
    vi.mocked(apiGet).mockResolvedValue(nearestGaugeFixture(gaugeFixture(), { stale: true }))
    const old = page(MIELEC)
    await flush()
    expect(old.stale.value).toBe(true)
    old.wrapper.unmount()
  })

  it('does not show a measurement from over three hours ago when the API is down', async () => {
    vi.useFakeTimers({ now: RIVERS_NOW })
    const { gauge, status, wrapper } = page(MIELEC)
    await flush()
    vi.mocked(apiGet).mockRejectedValue(new ApiFailure('unavailable'))
    // Measured 20 minutes before it came.
    await vi.advanceTimersByTimeAsync(2.6 * 3_600_000)
    expect([status.value, gauge.value?.id]).toEqual(['ready', '150210120'])
    await vi.advanceTimersByTimeAsync(0.3 * 3_600_000)
    expect([status.value, gauge.value]).toEqual(['error', null])
    wrapper.unmount()
    vi.useRealTimers()
  })

  it.each([
    ['a failure', () => Promise.reject(new ApiFailure('unavailable')), 'error'],
    ['an answer that is not ours', async () => '<html>', 'error'],
    ['no gauge near', async () => nearestGaugeFixture(null), 'ready']
  ])('tells %s apart', async (_, answer, expected) => {
    vi.mocked(apiGet).mockImplementationOnce(answer)
    const { gauge, status, wrapper } = page(MIELEC)
    await flush()
    expect([status.value, gauge.value]).toEqual([expected, null])
    wrapper.unmount()
  })
})
