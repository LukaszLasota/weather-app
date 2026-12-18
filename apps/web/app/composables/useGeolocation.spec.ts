import { afterEach, describe, expect, it, vi } from 'vitest'
import { useGeolocation } from './useGeolocation'

type Fail = (error: { code: number }) => void
type Ok = (position: { coords: { latitude: number; longitude: number } }) => void

/** navigator.geolocation that answers each call through `answer`. */
function fakeGeolocation(answer: (ok: Ok, fail: Fail, options: PositionOptions) => void) {
  const getCurrentPosition = vi.fn(answer)
  vi.stubGlobal('navigator', { ...navigator, geolocation: { getCurrentPosition } })
  return getCurrentPosition
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe('useGeolocation', () => {
  it('gives the coordinates and asks with a 10 s limit', async () => {
    const get = fakeGeolocation((ok) => ok({ coords: { latitude: 50.0614, longitude: 19.9366 } }))
    const geo = useGeolocation()
    await expect(geo.locate()).resolves.toEqual({ lat: 50.0614, lon: 19.9366 })
    expect(geo.status.value).toBe('done')
    expect(geo.error.value).toBeNull()
    expect(get.mock.calls[0]![2]).toMatchObject({ timeout: 10_000, enableHighAccuracy: false })
  })

  it.each([
    [1, 'denied'],
    [2, 'unavailable'],
    [3, 'timeout'],
    [9, 'unavailable']
  ])('maps error code %i to %s', async (code, kind) => {
    fakeGeolocation((_ok, fail) => fail({ code }))
    const geo = useGeolocation()
    await expect(geo.locate()).rejects.toThrow(kind)
    expect(geo.error.value).toBe(kind)
    expect(geo.status.value).toBe('error')
  })

  it('reports a browser without geolocation', async () => {
    vi.stubGlobal('navigator', { userAgent: 'test' })
    const geo = useGeolocation()
    await expect(geo.locate()).rejects.toThrow('unsupported')
    expect(geo.error.value).toBe('unsupported')
  })

  it('reports a browser that throws instead of answering', async () => {
    fakeGeolocation(() => {
      throw new Error('blocked')
    })
    const geo = useGeolocation()
    await expect(geo.locate()).rejects.toThrow('unavailable')
    expect(geo.status.value).toBe('error')
    expect(geo.error.value).toBe('unavailable')
  })

  it('gives up when the browser never answers', async () => {
    vi.useFakeTimers()
    fakeGeolocation(() => {})
    const geo = useGeolocation()
    const result = geo.locate().catch((e: Error) => e.message)
    expect(geo.status.value).toBe('locating')
    await vi.advanceTimersByTimeAsync(60_000)
    expect(await result).toBe('timeout')
    expect(geo.error.value).toBe('timeout')
  })

  it('clears an old error on a new attempt', async () => {
    let code = 1
    fakeGeolocation((ok, fail) =>
      code ? fail({ code }) : ok({ coords: { latitude: 1, longitude: 2 } })
    )
    const geo = useGeolocation()
    await geo.locate().catch(() => {})
    code = 0
    await geo.locate()
    expect(geo.error.value).toBeNull()
  })
})
