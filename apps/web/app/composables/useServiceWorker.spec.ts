import { afterEach, expect, it, vi } from 'vitest'
import { FORGET_ANSWERS } from '../utils/kept'
import { LATE_MS, forgetAnswers, handOver, loadedToKeep } from './useServiceWorker'

const loaded = (...entries: [path: string, startTime: number][]) =>
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue(
    entries.map(([path, startTime]) => ({
      name: new URL(path, location.origin).href,
      startTime
    })) as PerformanceEntry[]
  )
const paths = () => loadedToKeep().map((url) => url.replace(location.origin, ''))

afterEach(() => {
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

it('hands over the files and the newest answers of the page, each once', () => {
  loaded(
    ['/_nuxt/a.js', 1],
    ['/_nuxt/builds/latest.json', 2],
    ['/api/account', 3],
    ['https://tiles.openfreemap.org/_nuxt/b.js', 4],
    ...Array.from({ length: 40 }, (_, i): [string, number] => [`/api/places/${i}?lang=pl`, 5 + i]),
    ['/_nuxt/a.js', 50]
  )
  const list = paths()
  expect(list).toHaveLength(31)
  expect(list[0]).toBe('/_nuxt/a.js')
  expect(list[1]).toBe('/api/places/10?lang=pl')
})

it('hands over no answer from before someone signed out', async () => {
  vi.spyOn(performance, 'now').mockReturnValue(100)
  await forgetAnswers()
  loaded(['/_nuxt/a.js', 1], ['/api/air?lat=1&lon=2', 99], ['/api/air?lat=3&lon=4', 101])
  expect(paths()).toEqual(['/_nuxt/a.js', '/api/air?lat=3&lon=4'])
})

it('hands over what comes late too, and reads each answer to its end', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const answers = new Map<string, Response>()
  const ask = vi.fn(async (url: string) => {
    const answer = new Response('{}')
    answers.set(url.replace(location.origin, ''), answer)
    return answer
  })
  vi.stubGlobal('fetch', ask)
  vi.spyOn(performance, 'now').mockReturnValue(300)
  loaded(['/_nuxt/a.js', 200], ['/api/air?lat=3&lon=4', 210])
  handOver()
  await vi.advanceTimersByTimeAsync(0)
  expect([...answers.keys()]).toEqual(['/_nuxt/a.js', '/api/air?lat=3&lon=4'])

  // One was on its way; the other was asked for through the service worker.
  loaded(
    ['/_nuxt/a.js', 200],
    ['/api/air?lat=3&lon=4', 210],
    ['/api/climate?lat=3&lon=4', 220],
    ['/api/places/1?lang=pl', 400]
  )
  await vi.advanceTimersByTimeAsync(LATE_MS)
  expect(ask).toHaveBeenCalledTimes(3)
  expect(answers.has('/api/climate?lat=3&lon=4')).toBe(true)
  expect([...answers.values()].every(({ bodyUsed }) => bodyUsed)).toBe(true)
})

it('hands over nothing late that is from before a sign-out', async () => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
  const ask = vi.fn(async (_url: string) => new Response('{}'))
  vi.stubGlobal('fetch', ask)
  const now = vi.spyOn(performance, 'now').mockReturnValue(1_000)
  loaded()
  handOver()
  now.mockReturnValue(1_500)
  forgetAnswers()
  loaded(['/api/climate?lat=3&lon=4', 900])
  await vi.advanceTimersByTimeAsync(LATE_MS)
  expect(ask).not.toHaveBeenCalled()
})

it('tells the service worker of a sign-out at once: the tab may be closed next', () => {
  const postMessage = vi.fn()
  vi.stubGlobal('navigator', { serviceWorker: { controller: { postMessage } } })
  void forgetAnswers()
  expect(postMessage).toHaveBeenCalledWith(FORGET_ANSWERS)
})
