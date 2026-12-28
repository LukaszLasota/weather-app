import { afterEach, expect, it, vi } from 'vitest'
import { forgetAnswers, loadedToKeep } from './useServiceWorker'

const loaded = (...entries: [path: string, startTime: number][]) =>
  vi.spyOn(performance, 'getEntriesByType').mockReturnValue(
    entries.map(([path, startTime]) => ({
      name: new URL(path, location.origin).href,
      startTime
    })) as PerformanceEntry[]
  )
const paths = () => loadedToKeep().map((url) => url.replace(location.origin, ''))

afterEach(() => vi.restoreAllMocks())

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
