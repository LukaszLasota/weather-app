import { Logger, type INestApplication } from '@nestjs/common'
import { apiErrorSchema, placeSchema, placeSearchResponseSchema } from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CachedFetcher } from '../src/cache/cached-fetcher.js'
import { SearchQuota } from '../src/http/new-places-quota.js'
import { normalizeQuery } from '../src/places/places.service.js'
import { StorageUnavailableError } from '../src/db/storage-error.js'
import { UpstreamError } from '../src/open-meteo/open-meteo.client.js'
import {
  type App,
  MemoryStore,
  createApiApp,
  fakeBudget,
  fakeClient,
  fakeGeo
} from './api-test-app.js'

let app: INestApplication<App>
let fetcher: CachedFetcher
let client: ReturnType<typeof fakeClient>
let geo: ReturnType<typeof fakeGeo>

beforeEach(async () => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
  client = fakeClient()
  geo = fakeGeo()
  ;({ app, fetcher } = await createApiApp(new MemoryStore(), client, fakeBudget(), geo))
})
afterEach(async () => {
  await fetcher.idle()
  await app.close()
  vi.restoreAllMocks()
})

const search = (query: string) =>
  request(app.getHttpServer())
    .get(`/api/places/search${query}`)
    .set('X-Forwarded-For', '198.51.100.7')

describe('GET /api/places/search', () => {
  it('finds Kraków and caches the search for any spelling of the same query', async () => {
    const response = await search(`?q=${encodeURIComponent('Kraków')}&lang=pl`).expect(200)
    const body = placeSearchResponseSchema.parse(response.body)
    expect(body.results[0]).toMatchObject({ name: 'Kraków', countryCode: 'PL' })
    expect(client.searchPlaces).toHaveBeenCalledWith('kraków', 'pl')
    expect(response.headers['cache-control']).toBe('public, max-age=86400')

    await search(`?q=${encodeURIComponent('  KRAKÓW ')}&lang=pl`).expect(200)
    expect(client.searchPlaces).toHaveBeenCalledTimes(1)
  })

  it('defaults to English', async () => {
    await search('?q=Krakow').expect(200)
    expect(client.searchPlaces).toHaveBeenCalledWith('krakow', 'en')
  })

  it.each([
    ['a one-letter query', '?q=a&lang=pl'],
    ['an unknown language', '?q=Krakow&lang=de'],
    ['no query', '?lang=pl']
  ])('answers %s with 400', async (_name, query) => {
    const response = await search(query).expect(400)
    expect(apiErrorSchema.parse(response.body)).toMatchObject({ error: 'Bad Request' })
    expect(response.headers['cache-control']).toBe('no-store')
    expect(client.searchPlaces).not.toHaveBeenCalled()
  })

  it('answers a query of control or invisible characters with 400', async () => {
    await search('?q=%00%00%00').expect(400)
    await search('?q=%E2%80%8B%E2%80%8B%E2%80%8B').expect(400)
    expect(client.searchPlaces).not.toHaveBeenCalled()
  })

  it('allows 60 new searches a minute (the place quota stops at 10)', async () => {
    for (let i = 0; i < 60; i++) await search(`?q=place${i}`).expect(200)
    expect(client.searchPlaces).toHaveBeenCalledTimes(60)
    // The 61st request meets the per-address request limit (60 a minute)
    // before the search quota; its own windows are tested in new-places-quota.spec.
    await search('?q=place60').expect(429)
    expect(client.searchPlaces).toHaveBeenCalledTimes(60)
  })

  it('refuses a new search once the search quota is used up', async () => {
    const quota = app.get(SearchQuota)
    for (let i = 0; i < 60; i++) quota.take('198.51.100.7')
    const refused = await search('?q=lizbona').expect(429)
    expect(refused.body).toMatchObject({ error: 'too_many_new_places' })
    expect(refused.headers['retry-after']).toBeDefined()
    expect(client.searchPlaces).not.toHaveBeenCalled()
  })

  it('keeps searches and new places apart', async () => {
    for (let i = 0; i < 10; i++) await search(`?q=place${i}`).expect(200)
    // The search quota is far from used up, and the place quota is untouched.
    await lookup('3094802').expect(200)
  })
})

const lookup = (path: string) =>
  request(app.getHttpServer()).get(`/api/places/${path}`).set('X-Forwarded-For', '198.51.100.7')

describe('GET /api/places/:id', () => {
  it('returns the place in the language asked for and caches it', async () => {
    const response = await lookup('3094802?lang=pl').expect(200)
    expect(placeSchema.parse(response.body)).toMatchObject({
      id: 3094802,
      name: 'Kraków',
      admin1: 'Województwo małopolskie',
      timezone: 'Europe/Warsaw'
    })
    expect(response.headers['cache-control']).toBe('public, max-age=86400')
    expect(client.getPlace).toHaveBeenCalledWith(3094802, 'pl')

    await lookup('3094802?lang=pl').expect(200)
    expect(client.getPlace).toHaveBeenCalledTimes(1)
    // Another language is another entry.
    await lookup('3094802').expect(200)
    expect(client.getPlace).toHaveBeenLastCalledWith(3094802, 'en')
  })

  it('answers an id the source does not know with 404 place_not_found, not cached', async () => {
    const response = await lookup('999999999?lang=pl').expect(404)
    expect(apiErrorSchema.parse(response.body)).toMatchObject({
      statusCode: 404,
      error: 'place_not_found'
    })
    expect(response.headers['cache-control']).toBe('no-store')
    await lookup('999999999?lang=pl').expect(404)
    expect(client.getPlace).toHaveBeenCalledTimes(2)
  })

  it('answers 502 source_error when the source sends an unusable answer', async () => {
    client.getPlace.mockRejectedValueOnce(new UpstreamError('bad_response', 400))
    const response = await lookup('3094802?lang=pl').expect(502)
    expect(response.body).toMatchObject({ error: 'source_error' })
  })

  it.each(['abc', '0', '-5', '1.5', '2147483648', '3094802?lang=de'])(
    'answers %s with 400 without asking the source',
    async (path) => {
      const response = await lookup(path).expect(400)
      expect(apiErrorSchema.parse(response.body)).toMatchObject({ error: 'Bad Request' })
      expect(client.getPlace).not.toHaveBeenCalled()
    }
  )

  it('still routes /search to the search, not to the id lookup', async () => {
    await search('?q=kra&lang=pl').expect(200)
    expect(client.searchPlaces).toHaveBeenCalledTimes(1)
    expect(client.getPlace).not.toHaveBeenCalled()
  })

  it("counts new lookups against the client's new-places quota", async () => {
    for (let i = 0; i < 10; i++) await lookup(`${1000 + i}`).expect(404)
    const refused = await lookup('3094802').expect(429)
    expect(refused.body).toMatchObject({ error: 'too_many_new_places' })
  })
})

describe('normalizeQuery', () => {
  it('trims, folds spaces and case, and composes accents', () => {
    expect(normalizeQuery('  Nowy   SĄCZ ')).toBe('nowy sącz')
    expect(normalizeQuery('Krako\u0301w')).toBe(normalizeQuery('Kraków'))
    expect(normalizeQuery('Kra\u200Bków')).toBe('kraków')
    // A pasted name can carry a soft hyphen or direction marks: one cache key still.
    expect(normalizeQuery('\u200EKra\u00ADków\u200F')).toBe('kraków')
    // Lower case first: İ lowers to i + a combining dot, which NFC cannot compose.
    expect(normalizeQuery('İzmir')).toBe('i\u0307zmir')
  })
})

const nearest = (query: string) =>
  request(app.getHttpServer())
    .get(`/api/places/nearest${query}`)
    .set('X-Forwarded-For', '198.51.100.9')

describe('GET /api/places/nearest', () => {
  it('returns the nearest place like a lookup by id, in the language asked for', async () => {
    const response = await nearest('?lat=50.07&lon=19.93&lang=pl').expect(200)
    expect(placeSchema.parse(response.body)).toMatchObject({ id: 3094802, name: 'Kraków' })
    expect(response.headers['cache-control']).toBe('public, max-age=86400')
    expect(geo.nearest).toHaveBeenCalledWith(50.07, 19.93)
    // The name comes from the same cached lookup as GET /api/places/3094802.
    await lookup('3094802?lang=pl').expect(200)
    expect(client.getPlace).toHaveBeenCalledTimes(1)
  })

  it('answers 404 place_not_found when no place lies within 5 km', async () => {
    const response = await nearest('?lat=0&lon=0').expect(404)
    expect(apiErrorSchema.parse(response.body)).toMatchObject({
      error: 'place_not_found',
      message: 'No place within 5 km'
    })
    expect(client.getPlace).not.toHaveBeenCalled()
  })

  it('answers 503 when the place table cannot be read', async () => {
    geo.nearest.mockRejectedValueOnce(new StorageUnavailableError({ code: 'ER_NO_SUCH_TABLE' }))
    const response = await nearest('?lat=50.06&lon=19.94').expect(503)
    expect(apiErrorSchema.parse(response.body).statusCode).toBe(503)
  })

  it.each(['', '?lat=50', '?lat=91&lon=0', '?lat=50&lon=abc', '?lat=50&lon=19&lang=de'])(
    'answers %s with 400 without reading the table',
    async (query) => {
      await nearest(query).expect(400)
      expect(geo.nearest).not.toHaveBeenCalled()
    }
  )
})
