import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, shallowRef } from 'vue'
import { ApiFailure, apiGet } from '../utils/api'
import type { Coordinates } from './useForecast'
import {
  POINT_REFRESH_MS,
  POINT_RETRIES,
  POINT_RETRY_MS,
  POINT_TICK_MS,
  usePointData
} from './usePointData'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

interface Answer {
  value: number
  until: number
  stale?: boolean
}
const NOW = Date.parse('2026-12-23T12:00:00Z')
const HOUR = 3_600_000
const MIELEC = { latitude: 50.29, longitude: 21.42 }
const KRAKOW = { latitude: 50.06, longitude: 19.94 }

const answer = (value: number, until = NOW + 3 * HOUR): Answer => ({ value, until })
const fails = () => Promise.reject(new ApiFailure('unavailable'))
const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
  await nextTick()
}
/** Lets `ms` pass, and the page see it. */
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms + POINT_TICK_MS)

function page(start: Coordinates | null = MIELEC) {
  const point = shallowRef(start)
  let state!: ReturnType<typeof usePointData<Answer>>
  const wrapper = mount(
    defineComponent({
      setup() {
        state = usePointData<Answer>(() => point.value, {
          path: '/api/x',
          isAnswer: (body): body is Answer => typeof body === 'object',
          holdsUntil: ({ until }) => until,
          isStale: ({ stale }) => stale === true
        })
        return () => h('div')
      }
    })
  )
  const { stale } = state
  return {
    point,
    wrapper,
    stale,
    shown: () => [state.status.value, state.data.value?.value ?? null]
  }
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  vi.mocked(apiGet).mockImplementation(async () => answer(1))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.mocked(apiGet).mockReset()
})

describe('usePointData', () => {
  it('asks again every ten minutes, showing the last answer meanwhile', async () => {
    const { shown, wrapper } = page()
    await flush()
    expect(shown()).toEqual(['ready', 1])
    let give!: (body: unknown) => void
    vi.mocked(apiGet).mockReturnValue(new Promise((resolve) => (give = resolve)))
    await vi.advanceTimersByTimeAsync(POINT_REFRESH_MS - POINT_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(1)
    await pass(0)
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(shown()).toEqual(['ready', 1])
    give(answer(2))
    await flush()
    expect(shown()).toEqual(['ready', 2])
    wrapper.unmount()
    await pass(POINT_REFRESH_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
  })

  it('keeps an answer through failures only as long as it holds', async () => {
    vi.mocked(apiGet).mockImplementationOnce(async () => answer(1, NOW + POINT_REFRESH_MS + HOUR))
    vi.mocked(apiGet).mockImplementation(fails)
    const { shown, stale, wrapper } = page()
    await flush()
    expect(stale.value).toBe(false)
    await pass(POINT_REFRESH_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(shown()).toEqual(['ready', 1])
    expect(stale.value).toBe(true)
    await pass(HOUR + POINT_REFRESH_MS)
    expect(shown()).toEqual(['error', null])
    wrapper.unmount()
  })

  it('asks again as soon as what it shows stops holding', async () => {
    vi.mocked(apiGet).mockImplementationOnce(async () => answer(1, NOW + 5 * 60_000))
    vi.mocked(apiGet).mockImplementation(async () => answer(2))
    const { shown, wrapper } = page()
    await flush()
    await vi.advanceTimersByTimeAsync(5 * 60_000 - POINT_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(1)
    await pass(0)
    expect(shown()).toEqual(['ready', 2])
    wrapper.unmount()
  })

  it('asks a few times soon when its clock takes a new answer for too old', async () => {
    vi.mocked(apiGet).mockImplementation(async () => answer(1, NOW - HOUR))
    const { shown, wrapper } = page()
    await flush()
    expect(shown()).toEqual(['ready', 1])
    for (let i = 1; i <= POINT_RETRIES; i++) await pass(POINT_RETRY_MS)
    expect(apiGet).toHaveBeenCalledTimes(1 + POINT_RETRIES)
    await vi.advanceTimersByTimeAsync(POINT_REFRESH_MS - 2 * POINT_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(1 + POINT_RETRIES)
    expect(shown()).toEqual(['ready', 1])
    wrapper.unmount()
  })

  it('tries again soon after a failure, but not for ever', async () => {
    vi.mocked(apiGet).mockImplementation(fails)
    const { shown, wrapper } = page()
    await flush()
    expect(shown()).toEqual(['error', null])
    for (let i = 0; i < POINT_RETRIES; i++) await pass(POINT_RETRY_MS)
    expect(apiGet).toHaveBeenCalledTimes(1 + POINT_RETRIES)
    await pass(2 * POINT_RETRY_MS)
    expect(apiGet).toHaveBeenCalledTimes(1 + POINT_RETRIES)
    vi.mocked(apiGet).mockImplementation(async () => answer(3))
    await pass(POINT_REFRESH_MS)
    expect(shown()).toEqual(['ready', 3])
    wrapper.unmount()
  })

  it('asks again soon after an old answer, a few times', async () => {
    vi.mocked(apiGet).mockImplementation(async () => ({ ...answer(1), stale: true }))
    const { shown, stale, wrapper } = page()
    await flush()
    expect(stale.value).toBe(true)
    for (let i = 0; i < POINT_RETRIES; i++) await pass(POINT_RETRY_MS)
    await pass(2 * POINT_RETRY_MS)
    expect(apiGet).toHaveBeenCalledTimes(1 + POINT_RETRIES)
    vi.mocked(apiGet).mockImplementation(async () => answer(2))
    await pass(POINT_REFRESH_MS)
    expect(shown()).toEqual(['ready', 2])
    expect(stale.value).toBe(false)
    wrapper.unmount()
  })

  it('keeps an answer that still holds after a sleep, also with the network not back yet', async () => {
    const { shown, stale, wrapper } = page()
    await flush()
    vi.mocked(apiGet).mockImplementation(fails)
    vi.setSystemTime(NOW + 25 * 60_000)
    await vi.advanceTimersByTimeAsync(POINT_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(shown()).toEqual(['ready', 1])
    expect(stale.value).toBe(true)
    wrapper.unmount()
  })

  it('shows nothing from before a long sleep while it asks', async () => {
    const { shown, wrapper } = page()
    await flush()
    vi.mocked(apiGet).mockReturnValue(new Promise(() => {}))
    vi.setSystemTime(NOW + 8 * HOUR)
    await vi.advanceTimersByTimeAsync(POINT_TICK_MS)
    expect(shown()).toEqual(['loading', null])
    wrapper.unmount()
  })

  it('asks again when the clock is set back', async () => {
    const { wrapper } = page()
    await flush()
    vi.setSystemTime(NOW - 6 * HOUR)
    await vi.advanceTimersByTimeAsync(POINT_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('does not ask again while hidden, and does at once when seen', async () => {
    const { wrapper } = page()
    await flush()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await pass(POINT_REFRESH_MS)
    expect(apiGet).toHaveBeenCalledTimes(1)
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(apiGet).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('forgets the answer for the last point at once', async () => {
    const { point, shown, wrapper } = page()
    await flush()
    vi.mocked(apiGet).mockReturnValue(new Promise(() => {}))
    point.value = KRAKOW
    await flush()
    expect(shown()).toEqual(['loading', null])
    point.value = null
    await flush()
    expect(shown()).toEqual(['off', null])
    wrapper.unmount()
  })
})
