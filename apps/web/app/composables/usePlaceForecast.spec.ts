import { mount } from '@vue/test-utils'
import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick, ref, watch } from 'vue'
import { forecastFixture, krakow, zakopane } from '../../test/forecast-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import { LAST_PLACE_KEY, usePlacesStore } from '../stores/places'
import { AFTER_COPY_MS, BACK_ONLINE_MS } from './useOnline'
import { NAME_WAIT_MS, usePlaceForecast } from './usePlaceForecast'
import { TICK_MS } from './useTicks'

vi.mock('../utils/api', async (original) => ({
  ...(await original<typeof import('../utils/api')>()),
  apiGet: vi.fn()
}))

const answers = new Map<string, () => unknown>()

beforeEach(() => {
  localStorage.clear()
  // A fresh list of places for each test.
  setActivePinia(createPinia())
  answers.clear()
  answers.set('/api/places/3094802', () => krakow)
  answers.set('/api/forecast', () => forecastFixture())
  vi.mocked(apiGet).mockImplementation(async (path) => {
    const answer = answers.get(path)
    if (!answer) throw new ApiFailure('not_found')
    return answer()
  })
})

afterEach(() => vi.mocked(apiGet).mockReset())

function start(slug: string, locale: 'pl' | 'en' = 'en') {
  const address = ref(slug)
  let state!: ReturnType<typeof usePlaceForecast>
  const wrapper = mount({
    setup() {
      state = usePlaceForecast(address, ref(locale))
      return () => null
    }
  })
  return { ...state, address, stop: () => wrapper.unmount() }
}

const settled = async (status: { value: string }) =>
  vi.waitFor(() => expect(status.value).not.toBe('loading'))

describe('usePlaceForecast', () => {
  it('loads the place, then its forecast, and remembers it', async () => {
    answers.set('/api/places/3080866', () => zakopane)
    const { place, forecast, status, stop } = start('3080866-zakopane', 'pl')
    expect(status.value).toBe('loading')
    await settled(status)
    expect(status.value).toBe('ready')
    expect(place.value).toEqual({
      id: 3080866,
      name: 'Zakopane',
      admin1: 'Małopolskie',
      country: 'Polska',
      latitude: 49.29899,
      longitude: 19.94885
    })
    expect(forecast.value?.daily).toHaveLength(16)
    expect(vi.mocked(apiGet).mock.calls.map(([path, query]) => [path, query])).toEqual([
      ['/api/places/3080866', { lang: 'pl' }],
      ['/api/forecast', { lat: 49.29899, lon: 19.94885 }]
    ])
    expect(JSON.parse(localStorage.getItem(LAST_PLACE_KEY)!)).toEqual({
      slug: '3080866-zakopane',
      id: 3080866,
      names: { pl: 'Zakopane' },
      latitude: 49.29899,
      longitude: 19.94885
    })
    stop()
  })

  it('knows where a city of the map is, until the API says there is no such place', async () => {
    answers.delete('/api/places/3094802')
    const { point, status, stop } = start('3094802-krakow')
    expect(point.value).toEqual({ latitude: 50.06143, longitude: 19.93658 })
    await settled(status)
    expect(status.value).toBe('not_found')
    expect(point.value).toBeNull()
    stop()
  })

  it('asks for the forecast of a city of the map at once, and only once', async () => {
    let answer!: (place: unknown) => void
    answers.set('/api/places/3094802', () => new Promise((resolve) => (answer = resolve)))
    const { place, status, stop } = start('3094802-krakow')
    const forecasts = () =>
      vi
        .mocked(apiGet)
        .mock.calls.filter(([path]) => path === '/api/forecast')
        .map(([, at]) => at)
    expect(forecasts()).toEqual([{ lat: 50.06143, lon: 19.93658 }])
    expect(place.value).toBeNull()
    answer(krakow)
    await settled(status)
    expect(status.value).toBe('ready')
    expect(forecasts()).toHaveLength(1)
    stop()
  })

  it('asks again when a place kept in this browser has moved since', async () => {
    usePlacesStore().add({
      id: 3080866,
      names: { en: 'Zakopane' },
      admin1: null,
      country: null,
      latitude: 49.3,
      longitude: 19.95
    })
    answers.set('/api/places/3080866', () => zakopane)
    const { status, stop } = start('3080866-zakopane')
    await settled(status)
    expect(status.value).toBe('ready')
    expect(
      vi
        .mocked(apiGet)
        .mock.calls.filter(([path]) => path === '/api/forecast')
        .map(([, at]) => at)
    ).toEqual([
      { lat: 49.3, lon: 19.95 },
      { lat: 49.29899, lon: 19.94885 }
    ])
    usePlacesStore().remove(3080866)
    stop()
  })

  it('keeps the name learnt in the other language, and renames a saved place', async () => {
    const places = usePlacesStore()
    places.add({
      id: 3094802,
      names: { pl: 'Kraków' },
      admin1: null,
      country: null,
      latitude: 50.06,
      longitude: 19.94
    })
    const first = start('3094802-krakow', 'pl')
    await settled(first.status)
    first.stop()
    // The second visit, in English.
    answers.set('/api/places/3094802', () => ({ ...krakow, name: 'Krakow' }))
    const second = start('3094802-krakow', 'en')
    await settled(second.status)
    expect(places.lastPlace?.names).toEqual({ pl: 'Kraków', en: 'Krakow' })
    expect(places.places[0]!.names).toEqual({ pl: 'Kraków', en: 'Krakow' })
    second.stop()
  })

  it('remembers my location without a name', async () => {
    usePlacesStore().setOwnPosition('@50.06,19.94')
    const { status, stop } = start('@50.06,19.94')
    await settled(status)
    expect(usePlacesStore().lastPlace).toEqual({
      slug: '@50.06,19.94',
      id: null,
      names: {},
      latitude: 50.06,
      longitude: 19.94
    })
    stop()
  })

  it('names a position after the nearest place, keeping its own point', async () => {
    answers.set('/api/places/nearest', () => krakow)
    const { place, status, stop } = start('@50.06,19.94', 'pl')
    await settled(status)
    expect(status.value).toBe('ready')
    expect(place.value).toEqual({
      id: null,
      name: 'Kraków',
      admin1: 'Małopolskie',
      country: 'Polska',
      latitude: 50.06,
      longitude: 19.94,
      // What "my places" would keep: the place itself.
      nearest: { id: 3094802, latitude: 50.06143, longitude: 19.93658 }
    })
    // Both requests go out at once; the forecast is for the position itself.
    expect(vi.mocked(apiGet).mock.calls.map(([path, query]) => [path, query])).toEqual([
      ['/api/forecast', { lat: 50.06, lon: 19.94 }],
      ['/api/places/nearest', { lat: 50.06, lon: 19.94, lang: 'pl' }]
    ])
    stop()
  })

  it.each([
    ['no place nearby (404)', () => Promise.reject(new ApiFailure('not_found'))],
    ['the API failing', () => Promise.reject(new ApiFailure('unavailable'))],
    ['an answer that is no place', () => '<html>'],
    ['a place without an id', () => ({ ...krakow, id: undefined })]
  ])(
    'shows a position without a name with %s, and still shows its forecast',
    async (_n, answer) => {
      answers.set('/api/places/nearest', answer)
      const { place, forecast, status, stop } = start('@50.06,19.94')
      await settled(status)
      expect(status.value).toBe('ready')
      expect(place.value).toMatchObject({
        id: null,
        name: '50.06°\u00a0N, 19.94°\u00a0E',
        admin1: null
      })
      expect(forecast.value?.daily).toHaveLength(16)
      stop()
    }
  )

  it('calls only the visitor\'s own position "my location", also after a reload', async () => {
    usePlacesStore().setOwnPosition('@50.06,19.94')
    const first = start('@50.06,19.94')
    await settled(first.status)
    expect(first.place.value?.name).toBe('My location')
    first.stop()
    // A new page: only what the browser keeps is left.
    setActivePinia(createPinia())
    const reloaded = start('@50.06,19.94')
    await settled(reloaded.status)
    expect(reloaded.place.value?.name).toBe('My location')
    reloaded.address.value = '@54.9,18.9'
    await vi.waitFor(() => expect(reloaded.place.value?.name).toBe('54.9°\u00a0N, 18.9°\u00a0E'))
    await vi.waitFor(() => expect(usePlacesStore().lastPlace).toMatchObject({ own: false }))
    reloaded.stop()
  })

  it('does not remember a place when asked not to', async () => {
    const scope = effectScope()
    const { status } = scope.run(() =>
      usePlaceForecast(ref('3094802-krakow'), ref('en'), { remember: false })
    )!
    await settled(status)
    expect(status.value).toBe('ready')
    expect(usePlacesStore().lastPlace).toBeNull()
    scope.stop()
  })

  it("shows a position's forecast without waiting long for its name, then names it", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let answerName!: (place: unknown) => void
    answers.set('/api/places/nearest', () => new Promise((resolve) => (answerName = resolve)))
    const { place, status, stop } = start('@50.06,19.94')
    await vi.waitFor(() => expect(answerName).toBeDefined())
    await vi.advanceTimersByTimeAsync(NAME_WAIT_MS)
    await settled(status)
    expect(status.value).toBe('ready')
    expect(place.value).toMatchObject({ name: '50.06°\u00a0N, 19.94°\u00a0E', latitude: 50.06 })
    answerName(krakow)
    await vi.waitFor(() => expect(place.value?.name).toBe('Kraków'))
    expect(place.value).toMatchObject({ id: null, admin1: 'Małopolskie', latitude: 50.06 })
    stop()
    vi.useRealTimers()
  })

  it('keeps a late name off another address', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    let answerName!: (place: unknown) => void
    answers.set('/api/places/nearest', () => new Promise((resolve) => (answerName = resolve)))
    const { place, status, address, stop } = start('@50.06,19.94')
    await vi.waitFor(() => expect(answerName).toBeDefined())
    await vi.advanceTimersByTimeAsync(NAME_WAIT_MS)
    await settled(status)
    address.value = '3094802-krakow'
    await vi.waitFor(() => expect(place.value?.id).toBe(3094802))
    answerName({ ...krakow, name: 'Elsewhere' })
    await vi.advanceTimersByTimeAsync(10)
    expect(place.value?.name).toBe('Kraków')
    stop()
    vi.useRealTimers()
  })

  it('knows that the name is on its way until the last one asked for has come', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    // As the network does it: a request that is given up fails at once.
    const asked: ((place: unknown) => void)[] = []
    const answer = vi.mocked(apiGet).getMockImplementation()!
    vi.mocked(apiGet).mockImplementation((path, query, signal) =>
      path === '/api/places/nearest'
        ? new Promise((resolve, reject) => {
            asked.push(resolve)
            signal?.addEventListener('abort', () => reject(signal.reason as Error))
          })
        : answer(path, query, signal)
    )
    const { naming, place, status, retry, stop } = start('@50.06,19.94')
    await vi.waitFor(() => expect(asked).toHaveLength(1))
    await vi.advanceTimersByTimeAsync(NAME_WAIT_MS)
    await settled(status)
    expect(naming.value).toBe(true)
    retry()
    await vi.waitFor(() => expect(asked).toHaveLength(2))
    await vi.advanceTimersByTimeAsync(10)
    expect(naming.value).toBe(true)
    asked[1]!(krakow)
    await vi.waitFor(() => expect(naming.value).toBe(false))
    await vi.waitFor(() => expect(place.value?.nearest?.id).toBe(3094802))
    stop()
    vi.useRealTimers()
  })

  it('reports a failed forecast for a position while the name is on its way', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    answers.set('/api/places/nearest', () => new Promise(() => {}))
    answers.set('/api/forecast', () => Promise.reject(new ApiFailure('unavailable')))
    const { status, failure, stop } = start('@50.06,19.94')
    await vi.advanceTimersByTimeAsync(NAME_WAIT_MS)
    await settled(status)
    expect(status.value).toBe('error')
    expect(failure.value?.kind).toBe('unavailable')
    stop()
    vi.useRealTimers()
  })

  it('gives not_found for a bad address without asking the API', async () => {
    const { status, stop } = start('abc')
    await nextTick()
    expect(status.value).toBe('not_found')
    expect(vi.mocked(apiGet)).not.toHaveBeenCalled()
    stop()
  })

  it('gives not_found when the API does not know the place', async () => {
    const { place, status, stop } = start('999999999-nowhere')
    await settled(status)
    expect(status.value).toBe('not_found')
    expect(place.value).toBeNull()
    expect(localStorage.getItem(LAST_PLACE_KEY)).toBeNull()
    stop()
  })

  it('reports a source failure and asks again on retry', async () => {
    answers.set('/api/forecast', () => {
      throw new ApiFailure('unavailable')
    })
    const { place, status, failure, retry, stop } = start('3094802-krakow')
    await settled(status)
    expect(status.value).toBe('error')
    expect(failure.value?.kind).toBe('unavailable')
    // The name is known, so the page can still say which place failed.
    expect(place.value?.name).toBe('Kraków')

    answers.set('/api/forecast', () => forecastFixture())
    retry()
    expect(status.value).toBe('loading')
    await settled(status)
    expect(status.value).toBe('ready')
    expect(failure.value).toBeNull()
    expect(vi.mocked(apiGet)).toHaveBeenCalledTimes(4)
    stop()
  })

  it('treats an answer of the wrong shape as a failure', async () => {
    answers.set('/api/forecast', () => '<!doctype html>')
    const { status, failure, stop } = start('3094802')
    await settled(status)
    expect(status.value).toBe('error')
    expect(failure.value?.kind).toBe('unknown')
    stop()
  })

  it('wraps an unexpected error', async () => {
    answers.set('/api/places/3094802', () => {
      throw new TypeError('boom')
    })
    const { status, failure, stop } = start('3094802')
    await settled(status)
    expect(failure.value).toBeInstanceOf(ApiFailure)
    expect(failure.value?.cause).toBeInstanceOf(TypeError)
    stop()
  })

  it('drops an answer that arrives after the page is gone', async () => {
    let release!: () => void
    answers.set(
      '/api/places/3094802',
      () => new Promise((resolve) => (release = () => resolve(krakow)))
    )
    const { place, status, stop } = start('3094802')
    await vi.waitFor(() => expect(release).toBeTypeOf('function'))
    const signal = vi.mocked(apiGet).mock.calls[0]![2]!
    stop()
    expect(signal.aborted).toBe(true)
    release()
    await new Promise((r) => setTimeout(r, 10))
    expect(place.value).toBeNull()
    expect(status.value).toBe('loading')
  })

  it('drops the old name for a new address, and its late answer', async () => {
    const { place, status, address, stop } = start('3094802')
    await settled(status)
    expect(place.value?.name).toBe('Kraków')

    let release!: () => void
    answers.set(
      '/api/places/2267057',
      () =>
        new Promise(
          (resolve) => (release = () => resolve({ ...krakow, id: 2267057, name: 'Lisbon' }))
        )
    )
    address.value = '2267057-lisbon'
    await nextTick()
    // The new place is unknown yet: no old name over its placeholders.
    expect(place.value).toBeNull()
    expect(status.value).toBe('loading')
    const first = vi.mocked(apiGet).mock.calls[2]![2]!

    address.value = '@50.06,19.94'
    await nextTick()
    expect(first.aborted).toBe(true)
    await settled(status)
    // Lisbon answers after the user moved on: it must not count.
    release()
    await new Promise((r) => setTimeout(r, 10))
    expect(place.value?.name).toBe('50.06°\u00a0N, 19.94°\u00a0E')
    stop()
  })

  it('keeps the name on screen while a retry loads', async () => {
    answers.set('/api/forecast', () => {
      throw new ApiFailure('network')
    })
    const { place, status, retry, stop } = start('3094802')
    await settled(status)
    expect(status.value).toBe('error')
    retry()
    expect(status.value).toBe('loading')
    expect(place.value?.name).toBe('Kraków')
    await settled(status)
    stop()
  })

  it('treats a forecast without a usable offset as a failure', async () => {
    answers.set('/api/forecast', () => forecastFixture((f) => (f.location.utcOffsetSeconds = 9e12)))
    const { status, failure, stop } = start('3094802')
    await settled(status)
    expect(status.value).toBe('error')
    expect(failure.value?.kind).toBe('unknown')
    stop()
  })

  describe('without a connection', () => {
    const offline = (kept: unknown = null) => {
      throw new ApiFailure('network', null, { kept })
    }
    /** A forecast fetched so many hours ago. */
    const fetched = (hours: number) =>
      forecastFixture((f) => {
        f.meta.forecastFetchedAt = new Date(Date.now() - hours * 3_600_000).toISOString()
      })

    it('shows what the browser kept, as old, until the network is back', async () => {
      answers.set('/api/places/3094802', () => offline(krakow))
      answers.set('/api/forecast', () => offline(fetched(47)))
      const { place, forecast, status, stop } = start('3094802-krakow', 'pl')
      await settled(status)
      expect(status.value).toBe('ready')
      expect(place.value?.name).toBe('Kraków')
      expect(forecast.value?.meta.stale).toBe(true)

      answers.set('/api/places/3094802', () => krakow)
      answers.set('/api/forecast', () => fetched(0))
      const seen: unknown[] = []
      watch([status, forecast], ([now, shown]) => seen.push([now, shown !== null]), {
        flush: 'sync'
      })
      window.dispatchEvent(new Event('online'))
      await vi.waitFor(() => expect(forecast.value?.meta.stale).toBe(false))
      // The old one stayed there meanwhile.
      expect(seen).toEqual([['ready', true]])
      stop()
    })

    it('asks again by itself when the server was only slow, and keeps the name', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      answers.set('/api/places/nearest', () => krakow)
      answers.set('/api/forecast', () => offline(fetched(1)))
      const { place, forecast, status, naming, stop } = start('@50.06,19.94', 'pl')
      const names: unknown[] = []
      watch(place, (now) => names.push(now?.name), { flush: 'sync' })
      await vi.advanceTimersByTimeAsync(0)
      expect(naming.value).toBe(false)
      const waited = vi.fn()
      watch(naming, waited, { flush: 'sync' })
      expect(status.value).toBe('ready')
      expect(names).toEqual(['Kraków'])
      const asked = () => vi.mocked(apiGet).mock.calls.filter(([p]) => p === '/api/forecast').length
      const before = asked()

      // The name is slower now than the page waits for one.
      answers.set('/api/places/nearest', () => new Promise(() => {}))
      let come!: (value: unknown) => void
      answers.set('/api/forecast', () => new Promise((resolve) => (come = resolve)))
      await vi.advanceTimersByTimeAsync(AFTER_COPY_MS[0]! + NAME_WAIT_MS)
      expect(asked()).toBe(before + 1)
      come(fetched(0))
      await vi.advanceTimersByTimeAsync(0)
      expect(forecast.value?.meta.stale).toBe(false)
      expect(new Set(names)).toEqual(new Set(['Kraków']))
      // The page holds no room for a name asked for quietly.
      expect(waited).not.toHaveBeenCalled()
      await vi.advanceTimersByTimeAsync(AFTER_COPY_MS[1]!)
      expect(asked()).toBe(before + 1)
      stop()
      vi.useRealTimers()
    })

    it('lets a slow answer come after the network is back', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      answers.set('/api/forecast', () => offline(fetched(1)))
      const { status, stop } = start('3094802-krakow')
      await vi.advanceTimersByTimeAsync(0)
      expect(status.value).toBe('ready')
      vi.mocked(apiGet).mockClear()
      answers.set('/api/forecast', () => new Promise(() => {}))
      window.dispatchEvent(new Event('online'))
      await vi.advanceTimersByTimeAsync(BACK_ONLINE_MS[1]!)
      const paths = vi.mocked(apiGet).mock.calls.map(([path]) => path)
      expect(paths.filter((path) => path === '/api/forecast')).toHaveLength(1)
      stop()
      vi.useRealTimers()
    })

    it('shows no forecast older than two days, and asks again with the network', async () => {
      answers.set('/api/forecast', () => offline(fetched(49)))
      const { forecast, status, failure, stop } = start('3094802-krakow')
      await settled(status)
      expect(status.value).toBe('error')
      expect(failure.value?.kind).toBe('network')
      expect(forecast.value).toBeNull()
      answers.set('/api/forecast', () => fetched(0))
      window.dispatchEvent(new Event('online'))
      await vi.waitFor(() => expect(status.value).toBe('ready'))
      stop()
    })

    it('shows no copy past its two days on a page left open', async () => {
      vi.useFakeTimers()
      answers.set('/api/forecast', () => offline(old))
      const old = fetched(47)
      const { place, forecast, status, failure, stop } = start('3094802-krakow')
      await vi.advanceTimersByTimeAsync(3_600_000 - TICK_MS)
      expect(status.value).toBe('ready')
      await vi.advanceTimersByTimeAsync(2 * TICK_MS)
      expect(status.value).toBe('error')
      expect(failure.value?.kind).toBe('network')
      expect(forecast.value).toBeNull()
      expect(place.value?.name).toBe('Kraków')
      stop()
      vi.useRealTimers()
    })

    it('knows a place of this browser whose name was never asked for here', async () => {
      usePlacesStore().add({ ...zakopane, names: { pl: 'Zakopane PL' } })
      answers.set('/api/places/3080866', () => offline())
      answers.set('/api/forecast', () => offline(fetched(1)))
      const { place, status, stop } = start('3080866-zakopane', 'en')
      await settled(status)
      expect(status.value).toBe('ready')
      expect(place.value).toMatchObject({ id: 3080866, name: 'Zakopane PL' })
      // Not a name in English to keep.
      expect(usePlacesStore().places[0]?.names).toEqual({ pl: 'Zakopane PL' })
      expect(usePlacesStore().lastPlace).toBeNull()
      stop()
    })
  })

  describe('on a page left open', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => {
      vi.restoreAllMocks()
      vi.useRealTimers()
    })
    const asked = () =>
      vi.mocked(apiGet).mock.calls.filter(([path]) => path === '/api/forecast').length
    const HOUR = 3_600_000
    const fetchedAt = (ms: number, stale = false) =>
      forecastFixture(({ meta }) =>
        Object.assign(meta, { forecastFetchedAt: new Date(ms).toISOString(), stale })
      )

    it('asks for a newer forecast once the API has one, with the old one staying till then', async () => {
      const first = Date.now()
      answers.set('/api/forecast', () => fetchedAt(Date.now()))
      const { forecast, status, stop } = start('3094802-krakow')
      const seen: string[] = []
      watch(status, (now) => seen.push(now), { flush: 'sync' })
      await vi.advanceTimersByTimeAsync(HOUR - TICK_MS)
      expect(asked()).toBe(1)
      await vi.advanceTimersByTimeAsync(3 * TICK_MS)
      expect(asked()).toBe(2)
      expect(Date.parse(forecast.value!.meta.forecastFetchedAt)).toBeGreaterThan(first + HOUR)
      expect(seen).toEqual(['ready'])
      stop()
    })

    it('waits while no one sees the page, and ten minutes after a try that failed', async () => {
      const first = fetchedAt(Date.now())
      answers.set('/api/forecast', () => first)
      const { forecast, status, stop } = start('3094802-krakow')
      const hidden = vi.spyOn(document, 'hidden', 'get').mockReturnValue(true)
      await vi.advanceTimersByTimeAsync(3 * HOUR)
      expect(asked()).toBe(1)
      hidden.mockReturnValue(false)
      const fails = (kind: 'unavailable' | 'not_found') =>
        answers.set('/api/forecast', () => {
          throw new ApiFailure(kind)
        })
      fails('unavailable')
      document.dispatchEvent(new Event('visibilitychange'))
      await vi.advanceTimersByTimeAsync(9 * 60_000)
      expect(asked()).toBe(2)
      fails('not_found')
      await vi.advanceTimersByTimeAsync(2 * 60_000)
      expect(asked()).toBe(3)
      // What is on the page is better than that.
      expect(status.value).toBe('ready')
      expect(forecast.value).toEqual(first)
      stop()
    })

    it('asks sooner after an old answer, three times: a newer one may be on its way', async () => {
      // Also when only the weather now is old, and not the hours.
      const old = fetchedAt(Date.now(), true)
      answers.set('/api/forecast', () => old)
      const { stop } = start('3094802-krakow')
      await vi.advanceTimersByTimeAsync(9 * 60_000)
      expect(asked()).toBe(4)
      await vi.advanceTimersByTimeAsync(10 * 60_000)
      expect(asked()).toBe(5)
      stop()
    })

    it('asks no sooner than a refusal says', async () => {
      answers.set('/api/forecast', () => fetchedAt(Date.now(), true))
      const { forecast, stop } = start('3094802-krakow')
      await vi.advanceTimersByTimeAsync(0)
      answers.set('/api/forecast', () => {
        throw new ApiFailure('rate_limited', 1_800)
      })
      await vi.advanceTimersByTimeAsync(2 * 60_000)
      expect(asked()).toBe(2)
      answers.set('/api/forecast', () => fetchedAt(Date.now()))
      await vi.advanceTimersByTimeAsync(28 * 60_000)
      expect(asked()).toBe(2)
      await vi.advanceTimersByTimeAsync(3 * 60_000)
      expect(asked()).toBe(3)
      expect(forecast.value?.meta.stale).toBe(false)
      stop()
    })

    it('waits as long with a copy on the page when the network is back', async () => {
      const kept = fetchedAt(Date.now() - 2 * HOUR)
      answers.set('/api/forecast', () => {
        throw new ApiFailure('network', null, { kept })
      })
      const { forecast, stop } = start('3094802-krakow')
      await vi.advanceTimersByTimeAsync(0)
      answers.set('/api/forecast', () => {
        throw new ApiFailure('rate_limited', 600)
      })
      window.dispatchEvent(new Event('online'))
      await vi.advanceTimersByTimeAsync(9 * 60_000)
      expect(asked()).toBe(2)
      answers.set('/api/forecast', () => fetchedAt(Date.now()))
      await vi.advanceTimersByTimeAsync(2 * 60_000)
      expect(asked()).toBe(3)
      expect(forecast.value?.meta.stale).toBe(false)
      stop()
    })

    it('counts a try that failed after an old answer as well', async () => {
      answers.set('/api/forecast', () => fetchedAt(Date.now(), true))
      const { stop } = start('3094802-krakow')
      await vi.advanceTimersByTimeAsync(0)
      answers.set('/api/forecast', () => {
        throw new ApiFailure('unavailable')
      })
      await vi.advanceTimersByTimeAsync(9 * 60_000)
      expect(asked()).toBe(4)
      stop()
    })

    it('goes on asking when all it got was what the browser kept', async () => {
      const kept = fetchedAt(Date.now() - 2 * HOUR)
      answers.set('/api/forecast', () => {
        throw new ApiFailure('network', null, { kept })
      })
      const { forecast, stop } = start('3094802-krakow')
      // The tries soon after a copy are over by then.
      await vi.advanceTimersByTimeAsync(AFTER_COPY_MS[1]! + TICK_MS)
      expect(forecast.value?.meta.stale).toBe(true)
      answers.set('/api/forecast', () => fetchedAt(Date.now()))
      await vi.advanceTimersByTimeAsync(11 * 60_000)
      expect(forecast.value?.meta.stale).toBe(false)
      stop()
    })

    it('does not make its place the last one again, over another tab', async () => {
      answers.set('/api/forecast', () => fetchedAt(Date.now()))
      const { stop } = start('3094802-krakow')
      await vi.advanceTimersByTimeAsync(0)
      const places = usePlacesStore()
      expect(places.lastPlace?.id).toBe(3094802)
      const { id, latitude, longitude } = zakopane
      places.remember({
        slug: '3080866-zakopane',
        id,
        lang: 'en',
        name: 'Zakopane',
        latitude,
        longitude
      })
      await vi.advanceTimersByTimeAsync(HOUR + 2 * TICK_MS)
      expect(asked()).toBe(2)
      expect(places.lastPlace?.id).toBe(3080866)
      stop()
    })
  })

  it('keeps going when storage is blocked', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new DOMException('blocked', 'SecurityError')
    })
    const { status, stop } = start('3094802')
    await settled(status)
    expect(status.value).toBe('ready')
    setItem.mockRestore()
    stop()
  })
})
