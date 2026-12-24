import { type INestApplication, Logger } from '@nestjs/common'
import request from 'supertest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BudgetExhaustedError } from '../src/budget/budget.service.js'
import type { CachedFetcher } from '../src/cache/cached-fetcher.js'
import { UpstreamError } from '../src/open-meteo/open-meteo.client.js'
import { AppLogger } from '../src/observability/app-logger.js'
import { type App, MemoryStore, createApiApp, fakeClient } from './api-test-app.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const CLIENT_IP = '198.51.100.30'

let app: INestApplication<App>
let fetcher: CachedFetcher
let client: ReturnType<typeof fakeClient>
let store: MemoryStore
/** Every line the app wrote to stdout and stderr. */
let lines: string[]

beforeEach(async () => {
  lines = []
  for (const stream of [process.stdout, process.stderr])
    vi.spyOn(stream, 'write').mockImplementation((chunk: string | Uint8Array) => {
      lines.push(...String(chunk).split('\n').filter(Boolean))
      return true
    })
  client = fakeClient()
  store = new MemoryStore()
  ;({ app, fetcher } = await createApiApp(store, client))
  app.useLogger(new AppLogger())
})
afterEach(async () => {
  await fetcher.idle()
  await app.close()
  vi.restoreAllMocks()
  Logger.overrideLogger(true)
})

interface RequestLine {
  requestId: string
  method: string
  route: string | null
  status: number | null
  durationMs: number
  cache?: string
  aborted?: boolean
}

/** The request lines logged so far, parsed. The line is written once the response has closed. */
async function requestLines(): Promise<RequestLine[]> {
  await new Promise((resolve) => setImmediate(resolve))
  return lines
    .map((line) => JSON.parse(line) as { context?: string; message: unknown })
    .filter((record) => record.context === 'Request')
    .map((record) => record.message as RequestLine)
}

const get = (path: string) =>
  request(app.getHttpServer()).get(path).set('X-Forwarded-For', CLIENT_IP)

describe('request log', () => {
  it('logs one JSON line with the route pattern, never the query or the client address', async () => {
    const response = await get('/api/places/search?q=Krak%C3%B3w&lang=pl').expect(200)
    const id = response.headers['x-request-id']
    expect(id).toMatch(UUID)

    const [line, ...rest] = await requestLines()
    expect(rest).toEqual([])
    expect(line).toMatchObject({
      requestId: id,
      method: 'GET',
      route: '/api/places/search',
      status: 200,
      cache: 'miss'
    })
    expect(line!.durationMs).toBeGreaterThanOrEqual(0)
    // The id once, in the message.
    expect(lines.find((l) => l.includes('"context":"Request"'))).not.toMatch(/,"requestId"/)
    const all = lines.join('\n')
    expect(all).not.toMatch(/Krak|ków|q=/i)
    expect(all).not.toContain(CLIENT_IP)
  })

  it('logs a rejected query too, and gives every response its own id', async () => {
    const first = await get('/api/forecast?lat=999&lon=0').expect(400)
    const second = await get('/api/forecast?lat=999&lon=0').expect(400)
    expect(first.headers['x-request-id']).not.toBe(second.headers['x-request-id'])
    const logged = await requestLines()
    expect(logged.map((line) => [line.requestId, line.route, line.status])).toEqual([
      [first.headers['x-request-id'], '/api/forecast', 400],
      [second.headers['x-request-id'], '/api/forecast', 400]
    ])
    expect(logged[0]).not.toHaveProperty('cache')
  })

  it('reports the worse cache outcome, refused for our limits and error for failures', async () => {
    await get('/api/forecast?lat=50.06&lon=19.94').expect(200)
    await get('/api/forecast?lat=50.06&lon=19.94').expect(200)
    // One entry stale with a silent source, the other fresh: the line says stale.
    for (const [key, entry] of store.entries)
      if (key.startsWith('current:')) entry.freshUntil = new Date(Date.now() - 1000)
    client.current.mockRejectedValueOnce(new UpstreamError('unavailable'))
    await get('/api/forecast?lat=50.06&lon=19.94').expect(200)
    await fetcher.idle()
    client.forecast.mockRejectedValueOnce(new BudgetExhaustedError(new Date(Date.now() + 60_000)))
    await get('/api/forecast?lat=20&lon=20').expect(503)
    client.current.mockRejectedValue(new UpstreamError('unavailable'))
    await get('/api/forecast?lat=10&lon=10').expect(503)
    expect((await requestLines()).map((line) => line.cache)).toEqual([
      'miss',
      'hit',
      'stale',
      'refused',
      'error'
    ])
  })

  it('gives a throttled request an id and a line', async () => {
    for (let i = 0; i < 60; i++) await get('/api/forecast?lat=50.06&lon=19.94').expect(200)
    const response = await get('/api/forecast?lat=50.06&lon=19.94').expect(429)
    expect(response.headers['x-request-id']).toMatch(UUID)
    const last = (await requestLines()).at(-1)
    expect(last).toMatchObject({
      requestId: response.headers['x-request-id'],
      route: '/api/forecast',
      status: 429
    })
    expect(last).not.toHaveProperty('cache')
  })

  it('logs a request the client left before the answer as aborted, without a status', async () => {
    // The forecast answers only when the test says so, after the client left.
    const answer = client.forecast.getMockImplementation()!
    let release = () => {}
    client.forecast.mockImplementation(
      (lat, lon) =>
        new Promise((resolve) => {
          release = () => resolve(answer(lat, lon))
        })
    )
    const pending = get('/api/forecast?lat=50.06&lon=19.94')
    pending.then(
      () => undefined,
      () => undefined
    )
    await vi.waitFor(() => expect(client.forecast).toHaveBeenCalled())
    pending.abort()
    await vi.waitFor(async () => expect(await requestLines()).toHaveLength(1))
    release()
    const [line] = await requestLines()
    expect(line).toMatchObject({ route: '/api/forecast', status: null, aborted: true })
  })

  it('logs no request id outside a request', () => {
    new Logger('Test').log('outside')
    const record = JSON.parse(lines.find((line) => line.includes('"outside"'))!) as object
    expect(record).not.toHaveProperty('requestId')
  })

  it('puts the request id on warnings logged while serving it', async () => {
    client.current.mockRejectedValue(new UpstreamError('unavailable', 503))
    const response = await get('/api/forecast?lat=50.06&lon=19.94').expect(503)
    const warning = lines
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .find((record) => record.level === 'warn')
    expect(warning).toMatchObject({
      message: 'Open-Meteo unavailable (HTTP 503)',
      requestId: response.headers['x-request-id']
    })
  })

  it('logs a path no route matches as the catch-all pattern, without the path', async () => {
    const response = await get('/api/nothing/Krak%C3%B3w').expect(404)
    expect(response.headers['x-request-id']).toMatch(UUID)
    const [line] = await requestLines()
    expect(line).toMatchObject({ route: '*path', status: 404 })
    expect(lines.join('\n')).not.toMatch(/Krak|nothing/)
  })

  it('logs the docs, with no route for the Swagger UI files', async () => {
    await get('/api/docs-json').expect(200)
    await get('/api/docs/swagger-ui.css').expect(200)
    await get('/api/docs/package.json').expect(404)
    expect((await requestLines()).map((line) => [line.route, line.status])).toEqual([
      ['/api/docs-json', 200],
      [null, 200],
      [null, 404]
    ])
  })
})
