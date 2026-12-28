import { mount } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, h, nextTick, ref, shallowRef } from 'vue'
import { ApiFailure, apiGet } from '../utils/api'
import {
  DATA_REFRESH_MS,
  DATA_RETRIES,
  DATA_RETRY_MS,
  DATA_TICK_MS,
  type DataSource,
  useApiData
} from './useApiData'
import { AFTER_COPY_MS, BACK_ONLINE_MS } from './useOnline'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

interface Answer {
  value: number
  until: number
  stale?: boolean
}
const shown = ref(true)
const NOW = Date.parse('2026-12-23T12:00:00Z')
const HOUR = 3_600_000
const MIELEC = { lat: 50.29, lon: 21.42 }
const KRAKOW = { lat: 50.06, lon: 19.94 }

const answer = (value: number, until = NOW + 3 * HOUR): Answer => ({ value, until })
const fails = () => Promise.reject(new ApiFailure('unavailable'))
const flush = async () => {
  for (let i = 0; i < 6; i++) await Promise.resolve()
  await nextTick()
}
/** Lets `ms` pass, and the page see it. */
const pass = (ms: number) => vi.advanceTimersByTimeAsync(ms + DATA_TICK_MS)

function page(
  start: Record<string, number> | null = MIELEC,
  { prune, every }: Partial<Pick<DataSource<Answer>, 'prune' | 'every'>> = {}
) {
  const query = shallowRef(start)
  let state!: ReturnType<typeof useApiData<Answer>>
  const wrapper = mount(
    defineComponent({
      setup() {
        state = useApiData<Answer>(() => query.value, {
          path: '/api/x',
          isAnswer: (body): body is Answer => typeof body === 'object',
          holdsUntil: ({ until }) => until,
          isStale: ({ stale }) => stale === true,
          prune,
          every,
          shown: () => shown.value
        })
        return () => h('div')
      }
    })
  )
  const { stale, failure, retry } = state
  const says = () => [state.status.value, state.data.value?.value ?? null]
  return { query, wrapper, stale, failure, retry, says }
}

beforeEach(() => {
  vi.useFakeTimers({ now: NOW })
  shown.value = true
  vi.mocked(apiGet).mockImplementation(async () => answer(1))
})
afterEach(() => {
  vi.useRealTimers()
  vi.restoreAllMocks()
  vi.mocked(apiGet).mockReset()
})

describe('useApiData', () => {
  it('asks again every ten minutes, showing the last answer meanwhile', async () => {
    const { says, wrapper } = page()
    await flush()
    expect(says()).toEqual(['ready', 1])
    let give!: (body: unknown) => void
    vi.mocked(apiGet).mockReturnValue(new Promise((resolve) => (give = resolve)))
    await vi.advanceTimersByTimeAsync(DATA_REFRESH_MS - DATA_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(1)
    await pass(0)
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(says()).toEqual(['ready', 1])
    give(answer(2))
    await flush()
    expect(says()).toEqual(['ready', 2])
    wrapper.unmount()
    await pass(DATA_REFRESH_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
  })

  it('keeps an answer through failures only as long as it holds', async () => {
    vi.mocked(apiGet).mockImplementationOnce(async () => answer(1, NOW + DATA_REFRESH_MS + HOUR))
    vi.mocked(apiGet).mockImplementation(fails)
    const { says, stale, wrapper } = page()
    await flush()
    expect(stale.value).toBe(false)
    await pass(DATA_REFRESH_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(says()).toEqual(['ready', 1])
    expect(stale.value).toBe(true)
    await pass(HOUR + DATA_REFRESH_MS)
    expect(says()).toEqual(['error', null])
    wrapper.unmount()
  })

  it('drops from a kept answer what no longer holds', async () => {
    vi.mocked(apiGet).mockImplementationOnce(async () => answer(1))
    vi.mocked(apiGet).mockImplementation(fails)
    const { says, wrapper } = page(MIELEC, {
      prune: (kept, now) => ({ ...kept, value: now - NOW })
    })
    await flush()
    expect(says()).toEqual(['ready', 1])
    await pass(DATA_REFRESH_MS)
    expect(says()).toEqual(['ready', expect.any(Number)])
    expect(says()[1]).toBeGreaterThanOrEqual(DATA_REFRESH_MS)
    wrapper.unmount()
  })

  it('asks again as soon as what it shows stops holding', async () => {
    vi.mocked(apiGet).mockImplementationOnce(async () => answer(1, NOW + 5 * 60_000))
    vi.mocked(apiGet).mockImplementation(async () => answer(2))
    const { says, wrapper } = page()
    await flush()
    await vi.advanceTimersByTimeAsync(5 * 60_000 - DATA_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(1)
    await pass(0)
    expect(says()).toEqual(['ready', 2])
    wrapper.unmount()
  })

  it('asks a few times soon when its clock takes a new answer for too old', async () => {
    vi.mocked(apiGet).mockImplementation(async () => answer(1, NOW - HOUR))
    const { says, wrapper } = page()
    await flush()
    expect(says()).toEqual(['ready', 1])
    for (let i = 1; i <= DATA_RETRIES; i++) await pass(DATA_RETRY_MS)
    expect(apiGet).toHaveBeenCalledTimes(1 + DATA_RETRIES)
    await vi.advanceTimersByTimeAsync(DATA_REFRESH_MS - 2 * DATA_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(1 + DATA_RETRIES)
    expect(says()).toEqual(['ready', 1])
    wrapper.unmount()
  })

  it('tries again soon after a failure, but not for ever', async () => {
    vi.mocked(apiGet).mockImplementation(fails)
    const { says, wrapper } = page()
    await flush()
    expect(says()).toEqual(['error', null])
    for (let i = 0; i < DATA_RETRIES; i++) await pass(DATA_RETRY_MS)
    expect(apiGet).toHaveBeenCalledTimes(1 + DATA_RETRIES)
    await pass(2 * DATA_RETRY_MS)
    expect(apiGet).toHaveBeenCalledTimes(1 + DATA_RETRIES)
    vi.mocked(apiGet).mockImplementation(async () => answer(3))
    await pass(DATA_REFRESH_MS)
    expect(says()).toEqual(['ready', 3])
    wrapper.unmount()
  })

  it('asks again soon after an old answer, a few times', async () => {
    vi.mocked(apiGet).mockImplementation(async () => ({ ...answer(1), stale: true }))
    const { says, stale, wrapper } = page()
    await flush()
    expect(stale.value).toBe(true)
    for (let i = 0; i < DATA_RETRIES; i++) await pass(DATA_RETRY_MS)
    await pass(2 * DATA_RETRY_MS)
    expect(apiGet).toHaveBeenCalledTimes(1 + DATA_RETRIES)
    vi.mocked(apiGet).mockImplementation(async () => answer(2))
    await pass(DATA_REFRESH_MS)
    expect(says()).toEqual(['ready', 2])
    expect(stale.value).toBe(false)
    wrapper.unmount()
  })

  it('keeps an answer that still holds after a sleep, also with the network not back yet', async () => {
    const { says, stale, wrapper } = page()
    await flush()
    vi.mocked(apiGet).mockImplementation(fails)
    vi.setSystemTime(NOW + 25 * 60_000)
    await vi.advanceTimersByTimeAsync(DATA_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(says()).toEqual(['ready', 1])
    expect(stale.value).toBe(true)
    wrapper.unmount()
  })

  it('shows nothing from before a long sleep while it asks', async () => {
    const { says, wrapper } = page()
    await flush()
    vi.mocked(apiGet).mockReturnValue(new Promise(() => {}))
    vi.setSystemTime(NOW + 8 * HOUR)
    await vi.advanceTimersByTimeAsync(DATA_TICK_MS)
    expect(says()).toEqual(['loading', null])
    wrapper.unmount()
  })

  describe('without a connection', () => {
    const offline = (kept: Answer | null) => () =>
      Promise.reject(new ApiFailure('network', null, { kept }))

    it('shows what the browser kept, as old, and the new once there is a network', async () => {
      vi.mocked(apiGet).mockImplementation(offline(answer(1)))
      const { says, stale, wrapper } = page()
      await flush()
      expect(says()).toEqual(['ready', 1])
      expect(stale.value).toBe(true)
      // The browser says so a moment too early.
      window.dispatchEvent(new Event('online'))
      await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS[0]!)
      expect(apiGet).toHaveBeenCalledTimes(2)
      expect(says()).toEqual(['ready', 1])
      vi.mocked(apiGet).mockImplementation(async () => answer(2))
      await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS[1]!)
      expect(says()).toEqual(['ready', 2])
      expect(stale.value).toBe(false)
      // Nothing is missing now.
      await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS[2]!)
      expect(apiGet).toHaveBeenCalledTimes(3)
      wrapper.unmount()
    })

    it('lets a slow answer come after the network is back', async () => {
      vi.mocked(apiGet).mockImplementation(offline(answer(1)))
      const { says, wrapper } = page()
      await flush()
      let come!: (value: Answer) => void
      vi.mocked(apiGet).mockImplementation(() => new Promise((resolve) => (come = resolve)))
      window.dispatchEvent(new Event('online'))
      await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS[1]! + 1_000)
      expect(apiGet).toHaveBeenCalledTimes(2)
      come(answer(2))
      await flush()
      expect(says()).toEqual(['ready', 2])
      wrapper.unmount()
    })

    it('asks again also for what is asked for once, when there is a network', async () => {
      vi.mocked(apiGet).mockImplementation(offline(answer(1)))
      const { query, says, wrapper } = page(MIELEC, { every: Infinity })
      await flush()
      expect(says()).toEqual(['ready', 1])
      await vi.advanceTimersByTimeAsync(AFTER_COPY_MS.at(-1)! * 3)
      expect(apiGet).toHaveBeenCalledTimes(1 + AFTER_COPY_MS.length)
      // Another place has its own tries.
      vi.mocked(apiGet).mockClear()
      query.value = KRAKOW
      await flush()
      vi.mocked(apiGet).mockImplementation(async () => answer(2))
      await vi.advanceTimersByTimeAsync(AFTER_COPY_MS.at(-1)!)
      expect(says()).toEqual(['ready', 2])
      expect(apiGet).toHaveBeenCalledTimes(2)
      wrapper.unmount()
    })

    it('shows nothing kept that stopped holding', async () => {
      vi.mocked(apiGet).mockImplementation(offline(answer(1, NOW - 1)))
      const { says, failure, wrapper } = page()
      await flush()
      expect(says()).toEqual(['error', null])
      expect(failure.value?.kind).toBe('network')
      wrapper.unmount()
    })

    it.each([Infinity, undefined])('shows no copy past its time (every %s)', async (every) => {
      vi.mocked(apiGet).mockImplementation(offline(answer(1, NOW + HOUR)))
      const { says, failure, wrapper } = page(MIELEC, { every })
      await flush()
      await vi.advanceTimersByTimeAsync(HOUR - DATA_TICK_MS)
      expect(says()).toEqual(['ready', 1])
      await vi.advanceTimersByTimeAsync(2 * DATA_TICK_MS)
      expect(says()).toEqual(['error', null])
      expect(failure.value?.kind).toBe('network')
      wrapper.unmount()
    })

    it('drops from what was kept the parts that do not hold', async () => {
      vi.mocked(apiGet).mockImplementation(offline(answer(1)))
      const { says, wrapper } = page(MIELEC, { prune: (kept) => ({ ...kept, value: 7 }) })
      await flush()
      expect(says()).toEqual(['ready', 7])
      wrapper.unmount()
    })
  })

  it('asks again when the clock is set back', async () => {
    const { wrapper } = page()
    await flush()
    vi.setSystemTime(NOW - 6 * HOUR)
    await vi.advanceTimersByTimeAsync(DATA_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('does not ask again while hidden, and does at once when seen', async () => {
    const { wrapper } = page()
    await flush()
    const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
    await pass(DATA_REFRESH_MS)
    expect(apiGet).toHaveBeenCalledTimes(1)
    hidden.mockReturnValue(false)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(apiGet).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('forgets the answer to the last query at once', async () => {
    const { query, says, wrapper } = page()
    await flush()
    vi.mocked(apiGet).mockReturnValue(new Promise(() => {}))
    query.value = KRAKOW
    await flush()
    expect(says()).toEqual(['loading', null])
    query.value = null
    await flush()
    expect(says()).toEqual(['off', null])
    wrapper.unmount()
  })

  it('asks when the data are first shown, and not again for a while', async () => {
    shown.value = false
    const { says, wrapper } = page()
    await flush()
    expect(apiGet).not.toHaveBeenCalled()
    expect(says()).toEqual(['loading', null])
    shown.value = true
    await flush()
    expect(says()).toEqual(['ready', 1])
    shown.value = false
    await flush()
    shown.value = true
    await flush()
    expect(apiGet).toHaveBeenCalledTimes(1)
    wrapper.unmount()
  })

  it('asks for nothing while the data are not shown, and starts over after long', async () => {
    const { says, wrapper } = page()
    await flush()
    shown.value = false
    await pass(4 * HOUR)
    expect(apiGet).toHaveBeenCalledTimes(1)
    vi.mocked(apiGet).mockReturnValue(new Promise(() => {}))
    shown.value = true
    await flush()
    expect(apiGet).toHaveBeenCalledTimes(2)
    expect(says()).toEqual(['loading', null])
    wrapper.unmount()
  })

  it('leaves the API alone for as long as a refusal says', async () => {
    vi.mocked(apiGet).mockRejectedValueOnce(new ApiFailure('rate_limited', 300))
    const { says, wrapper } = page()
    await flush()
    expect(says()).toEqual(['error', null])
    await vi.advanceTimersByTimeAsync(300_000 - DATA_TICK_MS)
    expect(apiGet).toHaveBeenCalledTimes(1)
    await pass(0)
    expect(says()).toEqual(['ready', 1])
    wrapper.unmount()
  })

  it('shows nothing that stopped holding while it may not ask', async () => {
    vi.mocked(apiGet).mockImplementationOnce(async () => answer(1, NOW + DATA_REFRESH_MS + 60_000))
    vi.mocked(apiGet).mockRejectedValue(new ApiFailure('rate_limited', 3600))
    const { says, failure, stale, wrapper } = page()
    await flush()
    await pass(DATA_REFRESH_MS)
    expect(says()).toEqual(['ready', 1])
    expect(stale.value).toBe(true)
    await pass(60_000)
    expect(says()).toEqual(['error', null])
    expect(failure.value?.kind).toBe('rate_limited')
    expect(apiGet).toHaveBeenCalledTimes(2)
    wrapper.unmount()
  })

  it('says what went wrong, and asks again when told', async () => {
    vi.mocked(apiGet).mockRejectedValue(new ApiFailure('rate_limited'))
    const { says, failure, retry, wrapper } = page()
    await flush()
    expect(says()).toEqual(['error', null])
    expect(failure.value?.kind).toBe('rate_limited')
    vi.mocked(apiGet).mockImplementation(async () => '<!doctype html>')
    retry()
    expect(says()).toEqual(['loading', null])
    await flush()
    expect(failure.value?.kind).toBe('unknown')
    vi.mocked(apiGet).mockImplementation(async () => answer(4))
    retry()
    await flush()
    expect(says()).toEqual(['ready', 4])
    expect(failure.value).toBeNull()
    wrapper.unmount()
  })
})
