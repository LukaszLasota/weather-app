import type { INestApplication } from '@nestjs/common'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { IMGW_CREDIT } from '../src/imgw/imgw.client.js'
import { type App, createApiApp, fakeClient, MemoryStore } from './api-test-app.js'

interface OpenApiDocument {
  openapi: string
  info: { title: string; version: string }
  paths: Record<string, Record<string, OperationObject>>
  components: { schemas: Record<string, SchemaObject> }
}
interface OperationObject {
  description?: string
  tags?: string[]
  parameters?: {
    name: string
    in: string
    required?: boolean
    description?: string
    schema?: SchemaObject
  }[]
  responses: Record<
    string,
    {
      headers?: Record<string, { description: string }>
      content?: Record<string, { schema: { $ref?: string } }>
    }
  >
}
interface SchemaObject {
  type?: string
  properties?: Record<string, SchemaObject>
  required?: string[]
  enum?: unknown[]
  example?: unknown
  $ref?: string
  nullable?: boolean
}

/** The schema reference of a JSON response. */
function responseRef(operation: OperationObject | undefined, status: string): string | undefined {
  return operation?.responses[status]?.content?.['application/json']?.schema.$ref
}

describe('OpenAPI docs', () => {
  let app: INestApplication<App>
  let doc: OpenApiDocument

  beforeAll(async () => {
    ;({ app } = await createApiApp(new MemoryStore(), fakeClient()))
    const response = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200)
      .expect('Content-Type', /application\/json/)
    doc = response.body as OpenApiDocument
  })

  afterAll(async () => {
    await app.close()
  })

  it('describes the API with its title and the version /api/health reports', () => {
    expect(doc.openapi).toMatch(/^3\./)
    expect(doc.info).toEqual(expect.objectContaining({ title: 'WeatherHub API', version: '9.9.9' }))
  })

  it('lists the public routes with the global prefix', () => {
    expect(Object.keys(doc.paths)).toEqual(
      expect.arrayContaining([
        '/api/forecast',
        '/api/places/search',
        '/api/places/{id}',
        '/api/places/nearest',
        '/api/map/cities',
        '/api/warnings',
        '/api/counties',
        '/api/account',
        '/api/account/options',
        '/api/account/data',
        '/api/account/export',
        '/api/auth/sign-out',
        '/api/auth/sign-out-everywhere',
        '/api/health',
        '/api/status'
      ])
    )
  })

  it('has components for the responses, built from the shared Zod schemas', () => {
    const { ForecastResponse, PlaceSearchResponse, ApiError } = doc.components.schemas
    expect(ForecastResponse?.properties?.daily).toBeDefined()
    expect(ForecastResponse?.properties?.hourly).toBeDefined()
    expect(PlaceSearchResponse?.properties?.results).toBeDefined()
    expect(ApiError?.required).toEqual(expect.arrayContaining(['statusCode', 'error', 'message']))
  })

  it('documents the forecast query and its responses', () => {
    const get = doc.paths['/api/forecast']?.get
    const params = Object.fromEntries((get?.parameters ?? []).map((p) => [p.name, p]))
    expect(params.lat).toMatchObject({ in: 'query', required: true, schema: { example: '50.06' } })
    expect(params.lon).toMatchObject({ in: 'query', required: true, schema: { example: '19.94' } })
    expect(params.lat?.description).toMatch(/latitude/i)
    expect(get?.tags).toEqual(['forecast'])
    expect(responseRef(get, '200')).toBe('#/components/schemas/ForecastResponse')
    for (const status of ['400', '429', '502', '503']) {
      expect(responseRef(get, status), status).toBe('#/components/schemas/ApiError')
    }
  })

  it('documents the warnings with the sentences IMGW requires, and no call budget', () => {
    const get = doc.paths['/api/warnings']?.get
    expect(responseRef(get, '200')).toBe('#/components/schemas/WarningsResponse')
    expect(Object.keys(get!.responses).sort()).toEqual(['200', '429', '502', '503'])
    for (const sentence of IMGW_CREDIT) expect(get!.description).toContain(sentence)
  })

  it('documents the account and why its two refusals differ', () => {
    const get = doc.paths['/api/account']?.get
    expect(responseRef(get, '200')).toBe('#/components/schemas/Account')
    expect(Object.keys(get!.responses).sort()).toEqual(['200', '401', '429', '503'])
    const post = doc.paths['/api/auth/sign-out']?.post
    expect(Object.keys(post!.responses).sort()).toEqual(['204', '403', '429', '503'])
    const refusals = ['400', '401', '403', '409', '429', '503']
    const remove = doc.paths['/api/account']?.delete
    expect(Object.keys(remove!.responses).sort()).toEqual(['204', ...refusals])
    const put = doc.paths['/api/account/data']?.put
    expect(Object.keys(put!.responses).sort()).toEqual(['200', ...refusals, '413'].sort())
    expect(responseRef(put, '200')).toBe('#/components/schemas/AccountSaved')
  })

  it('documents the counties query and its responses', () => {
    const get = doc.paths['/api/counties']?.get
    expect(get?.parameters?.map((p) => [p.name, p.required, p.schema?.example])).toEqual([
      ['lat', true, '50.06,50.29'],
      ['lon', true, '19.94,21.42']
    ])
    for (const status of ['400', '429'])
      expect(responseRef(get, status), status).toBe('#/components/schemas/ApiError')
  })

  it('documents the place search query and its responses', () => {
    const get = doc.paths['/api/places/search']?.get
    const params = Object.fromEntries((get?.parameters ?? []).map((p) => [p.name, p]))
    expect(params.q).toMatchObject({ in: 'query', required: true, schema: { example: 'Kraków' } })
    expect(get?.tags).toEqual(['places'])
    expect(params.lang).toMatchObject({ in: 'query', required: false })
    expect(params.lang?.schema?.enum).toEqual(['pl', 'en'])
    expect(responseRef(get, '200')).toBe('#/components/schemas/PlaceSearchResponse')
    for (const status of ['400', '429', '502', '503']) {
      expect(responseRef(get, status), status).toBe('#/components/schemas/ApiError')
    }
  })

  it('documents the place lookup with its path parameter, 404 and Place component', () => {
    const get = doc.paths['/api/places/{id}']?.get
    const params = Object.fromEntries((get?.parameters ?? []).map((p) => [p.name, p]))
    expect(params.id).toMatchObject({ in: 'path', required: true, schema: { example: '3094802' } })
    expect(params.lang).toMatchObject({ in: 'query', required: false })
    expect(get?.tags).toEqual(['places'])
    expect(responseRef(get, '200')).toBe('#/components/schemas/Place')
    for (const status of ['400', '404', '429', '502', '503']) {
      expect(responseRef(get, status), status).toBe('#/components/schemas/ApiError')
    }
  })

  it('documents the nearest place with its query, 404 and Place component', () => {
    const get = doc.paths['/api/places/nearest']?.get
    const params = Object.fromEntries((get?.parameters ?? []).map((p) => [p.name, p]))
    expect(params.lat).toMatchObject({ in: 'query', required: true })
    expect(params.lon).toMatchObject({ in: 'query', required: true })
    expect(params.lang).toMatchObject({ in: 'query', required: false })
    expect(responseRef(get, '200')).toBe('#/components/schemas/Place')
    expect(responseRef(get, '404')).toBe('#/components/schemas/ApiError')
  })

  it('documents the map cities with their query and component', () => {
    const get = doc.paths['/api/map/cities']?.get
    const params = Object.fromEntries((get?.parameters ?? []).map((p) => [p.name, p]))
    expect(params.lang).toMatchObject({ in: 'query', required: false })
    expect(get?.tags).toEqual(['map'])
    expect(responseRef(get, '200')).toBe('#/components/schemas/MapCitiesResponse')
    expect(responseRef(get, '503')).toBe('#/components/schemas/ApiError')
  })

  it('documents the status route with its own component and only the throttler error', () => {
    const { StatusResponse } = doc.components.schemas
    expect(StatusResponse?.properties?.cache).toBeDefined()
    expect(StatusResponse?.properties?.budget?.nullable).toBe(true)
    const get = doc.paths['/api/status']?.get
    expect(get?.tags).toEqual(['status'])
    expect(responseRef(get, '200')).toBe('#/components/schemas/StatusResponse')
    expect(Object.keys(get?.responses ?? {}).sort()).toEqual(['200', '429'])
  })

  it('says when Retry-After comes', () => {
    const responses = doc.paths['/api/forecast']?.get?.responses
    expect(responses?.['429']?.headers?.['Retry-After']?.description).toMatch(/always/i)
    expect(responses?.['503']?.headers?.['Retry-After']?.description).toMatch(/budget_exhausted/)
  })

  it('serves the files Swagger UI loads', async () => {
    const server = app.getHttpServer()
    for (const path of [
      '/api/docs/',
      '/api/docs/swagger-ui.css',
      '/api/docs/swagger-ui-bundle.js',
      '/api/docs/swagger-ui-standalone-preset.js',
      '/api/docs/swagger-ui-init.js',
      '/api/docs/favicon-32x32.png'
    ]) {
      await request(server).get(path).expect(200)
    }
  })

  it('serves no other file of the Swagger UI package, and no YAML document', async () => {
    const server = app.getHttpServer()
    for (const path of [
      '/api/docs/package.json',
      '/api/docs/swagger-ui-bundle.js.map',
      '/api/docs/README.md',
      '/api/docs/oauth2-redirect.html',
      '/api/docs-yaml'
    ]) {
      const response = await request(server).get(path).expect(404)
      expect(response.headers['content-type'], path).toMatch(/application\/json/)
    }
  })

  it('serves Swagger UI as HTML', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/docs')
      .expect(200)
      .expect('Content-Type', /text\/html/)
    expect(response.text).toContain('swagger')
  })

  it('does not count the docs against the request limit', async () => {
    const server = app.getHttpServer()
    for (let i = 0; i < 61; i++) await request(server).get('/api/docs-json').expect(200)
  })
})
