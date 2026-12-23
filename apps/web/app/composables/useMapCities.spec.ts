import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick } from 'vue'
import { MAP_START, mapFixture } from '../../test/map-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import { EARLY_RETRIES, MISSING_RETRY_MS, STALE_RETRY_MS, useMapCities } from './useMapCities'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

const MINUTE_MS = 60_000
const complete = () =>
  mapFixture((body) => {
    body.cities = body.cities.slice(0, 2)
  })
const stale = () => {
  const body = complete()
  body.meta.stale = true
  return body
}

function page() {
  let state!: ReturnType<typeof useMapCities>
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useMapCities(() => 'pl')
        return () => h('div')
      }
    })
  )
  return { ...state, wrapper }
}

const flush = async () => {
  for (let i = 0; i < 5; i++) await Promise.resolve()
  await nextTick()
}

beforeEach(() => {
  vi.useFakeTimers({ now: MAP_START + 5 * MINUTE_MS })
  vi.mocked(apiGet).mockImplementation(async () => complete())
})
afterEach(() => {
  vi.useRealTimers()
  vi.mocked(apiGet).mockReset()
})

describe('useMapCities', () => {
  it('asks once in the language of the page, then after the full hour', async () => {
    const state = page()
    expect(state.status.value).toBe('loading')
    await flush()
    expect(state.status.value).toBe('ready')
    expect(state.now.value).toBe(MAP_START + 5 * MINUTE_MS)
    expect(apiGet).toHaveBeenCalledWith('/api/map/cities', { lang: 'pl' }, expect.anything())
    await vi.advanceTimersByTimeAsync(54 * MINUTE_MS)
    expect(apiGet).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(2 * MINUTE_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(state.now.value).toBe(MAP_START + 60 * MINUTE_MS + 1000)
    state.wrapper.unmount()
  })

  it('looks again soon after stale data, a few times only', async () => {
    vi.mocked(apiGet).mockImplementation(async () => stale())
    const state = page()
    await flush()
    expect(state.data.value?.meta.stale).toBe(true)
    await vi.advanceTimersByTimeAsync(STALE_RETRY_MS * (EARLY_RETRIES + 5))
    expect(apiGet).toHaveBeenCalledTimes(1 + EARLY_RETRIES)
    vi.mocked(apiGet).mockImplementation(async () => complete())
    await vi.advanceTimersByTimeAsync(56 * MINUTE_MS)
    expect(state.data.value?.meta.stale).toBe(false)
    state.wrapper.unmount()
  })

  it('waits for a new answer when cities are missing', async () => {
    vi.mocked(apiGet).mockResolvedValueOnce(mapFixture())
    const state = page()
    await flush()
    await vi.advanceTimersByTimeAsync(STALE_RETRY_MS * 2)
    expect(apiGet).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(MISSING_RETRY_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(state.data.value?.cities.every((city) => city.forecast)).toBe(true)
    state.wrapper.unmount()
  })

  it('keeps the data when a later look fails, and moves the clock on', async () => {
    const state = page()
    await flush()
    vi.mocked(apiGet).mockRejectedValue(new ApiFailure('network'))
    await vi.advanceTimersByTimeAsync(56 * MINUTE_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(state.status.value).toBe('ready')
    expect(state.data.value?.cities).toHaveLength(2)
    expect(state.now.value).toBeGreaterThan(MAP_START + 60 * MINUTE_MS)
    state.wrapper.unmount()
  })

  it('says why there is nothing to show, and asks again on demand', async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiFailure('unavailable'))
    const state = page()
    await flush()
    expect(state.status.value).toBe('error')
    expect(state.failure.value?.kind).toBe('unavailable')
    state.retry()
    expect(state.status.value).toBe('loading')
    await flush()
    expect(state.status.value).toBe('ready')
    state.wrapper.unmount()
  })

  it('refuses an answer of another shape', async () => {
    vi.mocked(apiGet).mockResolvedValueOnce('<!doctype html>')
    const state = page()
    await flush()
    expect(state.failure.value?.kind).toBe('unknown')
    state.wrapper.unmount()
  })

  it('stops asking once the page is left', async () => {
    const state = page()
    await flush()
    state.wrapper.unmount()
    await vi.advanceTimersByTimeAsync(180 * MINUTE_MS)
    expect(apiGet).toHaveBeenCalledTimes(1)
  })
})
