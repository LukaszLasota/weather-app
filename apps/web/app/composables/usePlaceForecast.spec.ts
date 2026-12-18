import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { effectScope, nextTick, ref } from 'vue'
import { forecastFixture, krakow } from '../../test/forecast-fixture'
import { ApiFailure, apiGet } from '../utils/api'
import { LAST_PLACE_KEY, usePlacesStore } from '../stores/places'
import { usePlaceForecast } from './usePlaceForecast'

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
  const scope = effectScope()
  const address = ref(slug)
  const state = scope.run(() => usePlaceForecast(address, ref(locale)))!
  return { ...state, address, stop: () => scope.stop() }
}

const settled = async (status: { value: string }) =>
  vi.waitFor(() => expect(status.value).not.toBe('loading'))

describe('usePlaceForecast', () => {
  it('loads the place, then its forecast, and remembers it', async () => {
    const { place, forecast, status, stop } = start('3094802-krakow', 'pl')
    expect(status.value).toBe('loading')
    await settled(status)
    expect(status.value).toBe('ready')
    expect(place.value).toEqual({
      id: 3094802,
      name: 'Kraków',
      admin1: 'Małopolskie',
      country: 'Polska',
      latitude: 50.06143,
      longitude: 19.93658
    })
    expect(forecast.value?.daily).toHaveLength(16)
    expect(vi.mocked(apiGet).mock.calls.map(([path, query]) => [path, query])).toEqual([
      ['/api/places/3094802', { lang: 'pl' }],
      ['/api/forecast', { lat: 50.06143, lon: 19.93658 }]
    ])
    expect(JSON.parse(localStorage.getItem(LAST_PLACE_KEY)!)).toEqual({
      slug: '3094802-krakow',
      id: 3094802,
      names: { pl: 'Kraków' },
      latitude: 50.06143,
      longitude: 19.93658
    })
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

  it('names a position "my location" and asks for its forecast alone', async () => {
    const { place, status, stop } = start('@50.06,19.94')
    await settled(status)
    expect(status.value).toBe('ready')
    expect(place.value).toMatchObject({ id: null, name: 'My location', latitude: 50.06 })
    expect(vi.mocked(apiGet)).toHaveBeenCalledOnce()
    stop()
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
    expect(place.value?.name).toBe('My location')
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
