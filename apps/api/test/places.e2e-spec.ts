import { Logger, type INestApplication } from '@nestjs/common'
import { apiErrorSchema, placeSearchResponseSchema } from '@weatherhub/shared'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CachedFetcher } from '../src/cache/cached-fetcher.js'
import { normalizeQuery } from '../src/places/places.service.js'
import { type App, MemoryStore, createApiApp, fakeClient } from './api-test-app.js'

let app: INestApplication<App>
let fetcher: CachedFetcher
let client: ReturnType<typeof fakeClient>

beforeEach(async () => {
  vi.spyOn(Logger.prototype, 'warn').mockImplementation(() => {})
  client = fakeClient()
  ;({ app, fetcher } = await createApiApp(new MemoryStore(), client))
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

  it("counts new searches against the client's new-places quota", async () => {
    for (let i = 0; i < 10; i++) await search(`?q=place${i}`).expect(200)
    const refused = await search('?q=place10').expect(429)
    expect(refused.body).toMatchObject({ error: 'too_many_new_places' })
    expect(client.searchPlaces).toHaveBeenCalledTimes(10)
    // Cached searches still answer.
    await search('?q=place0').expect(200)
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
