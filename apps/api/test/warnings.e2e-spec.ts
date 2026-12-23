import { Logger, type INestApplication } from '@nestjs/common'
import {
  type HydroWarning,
  type MeteoWarning,
  apiErrorSchema,
  countiesResponseSchema,
  warningsResponseSchema
} from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CachedFetcher } from '../src/cache/cached-fetcher.js'
import { StorageUnavailableError } from '../src/db/storage-error.js'
import { SourceError } from '../src/http/source-error.js'
import { FAILURE_PAUSE_MS, WARNINGS_POLICY } from '../src/warnings/warnings.service.js'
import {
  type App,
  MemoryStore,
  createApiApp,
  fakeClient,
  fakeImgw,
  warningList
} from './api-test-app.js'

let app: INestApplication<App>
let fetcher: CachedFetcher
let store: MemoryStore
let imgw: ReturnType<typeof fakeImgw>

const NOW = Date.parse('2026-12-23T12:00:00Z')
const at = (hours: number) => new Date(NOW + hours * 3_600_000).toISOString()
const wind = (change: Partial<MeteoWarning> = {}): MeteoWarning => ({
  id: 'Sk1',
  event: 'Silny wiatr',
  level: 2,
  probability: 80,
  from: at(-1),
  to: at(5),
  publishedAt: at(-3),
  text: 'Prognozuje się wystąpienie silnego wiatru.',
  comment: null,
  counties: ['1811'],
  ...change
})
const drought: HydroWarning = {
  id: 'Krakowie-1',
  event: 'Susza hydrologiczna',
  level: null,
  probability: null,
  from: at(-1000),
  to: null,
  publishedAt: at(-1000),
  text: 'Niskie przepływy.',
  comment: null,
  areas: [{ voivodeship: '18', description: 'Wisłoka' }]
}
const down = () => Promise.reject(new SourceError('IMGW', 'unavailable'))

beforeEach(async () => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
  vi.useFakeTimers({ toFake: ['Date'], now: NOW })
  store = new MemoryStore()
  imgw = fakeImgw()
  ;({ app, fetcher } = await createApiApp(store, fakeClient(), { imgw }))
})
afterEach(async () => {
  await fetcher.idle()
  await app.close()
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const get = (path = '/api/warnings') => request(app.getHttpServer()).get(path)
const read = async () => warningsResponseSchema.parse((await get().expect(200)).body)

describe('GET /api/warnings', () => {
  it('serves both lists, fetched once, for ten minutes', async () => {
    imgw.meteoWarnings.mockResolvedValue(warningList([wind()]))
    imgw.hydroWarnings.mockResolvedValue(warningList([drought]))
    const response = await get().expect(200).expect('Cache-Control', 'public, max-age=600')
    expect(warningsResponseSchema.parse(response.body)).toEqual({
      meteo: { fetchedAt: at(0), stale: false, complete: true, warnings: [wind()] },
      hydro: { fetchedAt: at(0), stale: false, complete: true, warnings: [drought] }
    })
    await get().expect(200)
    expect(imgw.meteoWarnings).toHaveBeenCalledTimes(1)
    expect(imgw.hydroWarnings).toHaveBeenCalledTimes(1)
  })

  it('leaves out warnings past their end, also those that end while cached', async () => {
    const soon = new Date(NOW + 60_000).toISOString()
    imgw.meteoWarnings.mockResolvedValue(
      warningList([
        wind({ id: 'past', to: at(0) }),
        wind({ id: 'ending', to: soon }),
        wind({ id: 'later', from: at(3), to: at(9) })
      ])
    )
    expect((await read()).meteo!.warnings.map((w) => w.id)).toEqual(['ending', 'later'])
    vi.setSystemTime(NOW + 60_000)
    expect((await read()).meteo!.warnings.map((w) => w.id)).toEqual(['later'])
    expect(imgw.meteoWarnings).toHaveBeenCalledTimes(1)
  })

  it('says a list is missing instead of showing it empty', async () => {
    imgw.meteoWarnings.mockImplementation(down)
    imgw.hydroWarnings.mockResolvedValue(warningList([drought]))
    const response = await get().expect(200).expect('Cache-Control', 'public, max-age=60')
    const body = warningsResponseSchema.parse(response.body)
    expect(body.meteo).toBeNull()
    expect(body.hydro!.warnings).toHaveLength(1)
  })

  it('says that a list is not complete', async () => {
    imgw.meteoWarnings.mockResolvedValue(warningList([], false))
    const { meteo, hydro } = await read()
    expect(meteo).toMatchObject({ complete: false, warnings: [] })
    expect(hydro!.complete).toBe(true)
  })

  it('does so for the river list too', async () => {
    imgw.meteoWarnings.mockResolvedValue(warningList([wind()]))
    imgw.hydroWarnings.mockImplementation(down)
    const { meteo, hydro } = await read()
    expect(meteo!.warnings).toHaveLength(1)
    expect(hydro).toBeNull()
  })

  it('is an error without either list, and leaves the source alone for a minute', async () => {
    imgw.meteoWarnings.mockImplementation(down)
    imgw.hydroWarnings.mockImplementation(down)
    const response = await get().expect(503).expect('Cache-Control', 'no-store')
    expect(apiErrorSchema.parse(response.body).error).toBe('source_unavailable')
    await get().expect(503)
    expect(imgw.meteoWarnings).toHaveBeenCalledTimes(1)
    vi.setSystemTime(NOW + FAILURE_PAUSE_MS)
    imgw.meteoWarnings.mockResolvedValue(warningList([]))
    expect((await read()).meteo!.warnings).toEqual([])
  })

  it('fetches a new list once ten minutes have passed, before it answers', async () => {
    imgw.meteoWarnings
      .mockResolvedValueOnce(warningList([]))
      .mockResolvedValue(warningList([wind({ level: 3 })]))
    expect((await read()).meteo!.warnings).toEqual([])
    vi.setSystemTime(NOW + WARNINGS_POLICY.freshMs)
    expect((await read()).meteo).toEqual({
      fetchedAt: new Date(NOW + WARNINGS_POLICY.freshMs).toISOString(),
      stale: false,
      complete: true,
      warnings: [wind({ level: 3 })]
    })
  })

  it('does not call a list stale that ran out while the other one was loading', async () => {
    const slowly = <T>(value: T, doneAt: number) => {
      return async () => {
        await new Promise((resolve) => setTimeout(resolve, 5))
        vi.setSystemTime(doneAt)
        return value
      }
    }
    imgw.hydroWarnings.mockImplementation(slowly(warningList([drought]), NOW + 400))
    await read()
    const again = NOW + WARNINGS_POLICY.freshMs
    vi.setSystemTime(again)
    imgw.meteoWarnings.mockImplementation(slowly(warningList([wind()]), again + 600))
    const response = await get().expect(200).expect('Cache-Control', 'public, max-age=0')
    const { hydro } = warningsResponseSchema.parse(response.body)
    expect(hydro).toMatchObject({ stale: false, fetchedAt: new Date(NOW + 400).toISOString() })
    expect(imgw.hydroWarnings).toHaveBeenCalledTimes(1)
  })

  it('serves an older list as stale while the source is down, for three hours at most', async () => {
    imgw.meteoWarnings.mockResolvedValueOnce(warningList([wind()])).mockImplementation(down)
    await read()
    vi.setSystemTime(NOW + WARNINGS_POLICY.freshMs)
    await get().expect(200).expect('Cache-Control', 'no-cache')
    vi.setSystemTime(NOW + 2 * 3_600_000)
    expect((await read()).meteo).toMatchObject({ stale: true, fetchedAt: at(0) })
    vi.setSystemTime(NOW + WARNINGS_POLICY.freshMs + WARNINGS_POLICY.staleMs)
    expect((await read()).meteo).toBeNull()
  })

  it('answers 502 for an answer it cannot read, also while it leaves the source alone', async () => {
    const bad = () => Promise.reject(new SourceError('IMGW', 'bad_response', 200))
    imgw.meteoWarnings.mockImplementation(bad)
    imgw.hydroWarnings.mockImplementation(bad)
    for (let i = 0; i < 2; i++)
      expect(apiErrorSchema.parse((await get().expect(502)).body).error).toBe('source_error')
    expect(imgw.meteoWarnings).toHaveBeenCalledTimes(1)
  })

  it('works without the database', async () => {
    store.failGet = new StorageUnavailableError(new Error('down'))
    imgw.meteoWarnings.mockResolvedValue(warningList([wind()]))
    expect((await read()).meteo!.warnings).toHaveLength(1)
  })

  it('logs a failed fetch once, a bug of ours with its stack', async () => {
    const warn = vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
    imgw.meteoWarnings.mockImplementation(down)
    imgw.hydroWarnings.mockRejectedValue(new TypeError('x is not a function'))
    await get().expect(503)
    await get().expect(503)
    const fetches = warn.mock.calls.filter(([text]) => String(text).startsWith('Could not fetch'))
    expect(fetches).toEqual([['Could not fetch the weather warnings: IMGW unavailable']])
    expect(error.mock.calls).toEqual([
      ['Could not fetch the river warnings', expect.stringContaining('TypeError')]
    ])
  })
})

describe('GET /api/counties', () => {
  it('names the county of each point, null abroad, and may be cached for a day', async () => {
    const response = await get('/api/counties?lat=50.19693,52.52&lon=21.27693,13.405')
      .expect(200)
      .expect('Cache-Control', 'public, max-age=86400')
    expect(countiesResponseSchema.parse(response.body).counties).toEqual([
      { code: '1811', name: 'mielecki', voivodeship: '18' },
      null
    ])
  })

  it('rejects points it cannot read', async () => {
    for (const query of ['', '?lat=50', '?lat=50,51&lon=20', '?lat=91&lon=0', '?lat=1&lat=2&lon=1'])
      await get(`/api/counties${query}`).expect(400).expect('Cache-Control', 'no-store')
  })
})
