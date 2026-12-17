import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import type request from 'supertest'
import { vi } from 'vitest'
import { AppModule } from '../src/app.module.js'
import { BudgetService } from '../src/budget/budget.service.js'
import { CACHE_STORE, type CacheStore, type StoredEntry } from '../src/cache/cache-store.js'
import { CachedFetcher } from '../src/cache/cached-fetcher.js'
import type { AppConfig } from '../src/config/config.js'
import { configureApp } from '../src/configure-app.js'
import { DbHealth } from '../src/db/db-health.js'
import { mapCurrent, mapForecast, mapPlaces } from '../src/open-meteo/mappers.js'
import { OpenMeteoClient } from '../src/open-meteo/open-meteo.client.js'
import { fixture } from './open-meteo-fixtures.js'

/** The HTTP server type supertest accepts. */
export type App = Parameters<typeof request>[0]

/** A CacheStore in memory; `failGet` makes every read throw. */
export class MemoryStore implements CacheStore {
  readonly entries = new Map<string, StoredEntry>()
  failGet: Error | undefined
  get(key: string): Promise<StoredEntry | undefined> {
    if (this.failGet) return Promise.reject(this.failGet)
    return Promise.resolve(this.entries.get(key))
  }
  set(key: string, entry: StoredEntry): Promise<void> {
    this.entries.set(key, entry)
    return Promise.resolve()
  }
  deleteExpired(): Promise<number> {
    return Promise.resolve(0)
  }
}

/** An Open-Meteo client answering with the recorded Kraków responses. */
export function fakeClient() {
  return {
    current: vi.fn((lat: number, lon: number) =>
      Promise.resolve(mapCurrent(fixture('current-krakow'), lat, lon))
    ),
    forecast: vi.fn((lat: number, lon: number) =>
      Promise.resolve(mapForecast(fixture('forecast-krakow'), lat, lon))
    ),
    searchPlaces: vi.fn<OpenMeteoClient['searchPlaces']>(() =>
      Promise.resolve(mapPlaces(fixture('search-krakow-pl')))
    )
  }
}

const config: AppConfig = {
  databaseUrl: 'mysql://x:y@127.0.0.1:1/none',
  port: 3001,
  version: '9.9.9'
}

/**
 * The real AppModule and app setup without a database or network: the cache
 * in memory, a fake Open-Meteo client, the budget and the health check stubbed.
 */
export async function createApiApp(
  store: MemoryStore,
  client: ReturnType<typeof fakeClient>
): Promise<{ app: INestApplication<App>; fetcher: CachedFetcher }> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config)] })
    .overrideProvider(CACHE_STORE)
    .useValue(store)
    .overrideProvider(OpenMeteoClient)
    .useValue(client)
    .overrideProvider(BudgetService)
    .useValue({ cleanup: () => Promise.resolve(0) })
    .overrideProvider(DbHealth)
    .useValue({ check: () => Promise.resolve(true) })
    .compile()
  const app = moduleRef.createNestApplication<INestApplication<App>>()
  configureApp(app)
  await app.init()
  return { app, fetcher: app.get(CachedFetcher) }
}
