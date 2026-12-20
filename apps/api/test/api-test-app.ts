import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import type request from 'supertest'
import { vi } from 'vitest'
import { AppModule } from '../src/app.module.js'
import { BUDGET_LIMITS } from '../src/budget/budget-windows.js'
import { BudgetService, type BudgetUsage } from '../src/budget/budget.service.js'
import { CACHE_STORE, type CacheStore, type StoredEntry } from '../src/cache/cache-store.js'
import { CachedFetcher } from '../src/cache/cached-fetcher.js'
import type { AppConfig } from '../src/config/config.js'
import { configureApp } from '../src/configure-app.js'
import { DbHealth } from '../src/db/db-health.js'
import { GeoPlacesStore } from '../src/geo-places/geo-places.store.js'
import { mapCurrent, mapForecast, mapPlace, mapPlaces } from '../src/open-meteo/mappers.js'
import { OpenMeteoClient, PlaceNotFoundError } from '../src/open-meteo/open-meteo.client.js'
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
    ),
    /** Knows Kraków (3094802) only; any other id is not found. */
    getPlace: vi.fn<OpenMeteoClient['getPlace']>((id) =>
      id === 3094802
        ? Promise.resolve(mapPlace(fixture('get-place-krakow-pl')))
        : Promise.reject(new PlaceNotFoundError())
    )
  }
}

/** A GeoPlacesStore that knows Kraków (3094802) within about 0.05° of its centre. */
export function fakeGeo() {
  return {
    nearest: vi.fn<GeoPlacesStore['nearest']>((lat, lon) =>
      Promise.resolve(Math.abs(lat - 50.06) < 0.05 && Math.abs(lon - 19.94) < 0.05 ? 3094802 : null)
    )
  }
}

/** A BudgetService with nothing spent and no block; tests change `usage`. */
export function fakeBudget() {
  const window = (limit: number) => ({ used: 0, limit })
  return {
    cleanup: () => Promise.resolve(0),
    usage: vi.fn<BudgetService['usage']>(() =>
      Promise.resolve<BudgetUsage>({
        windows: {
          minute: window(BUDGET_LIMITS.minute),
          hour: window(BUDGET_LIMITS.hour),
          day: window(BUDGET_LIMITS.day),
          month: window(BUDGET_LIMITS.month)
        },
        blockedUntil: null
      })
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
 * in memory, a fake Open-Meteo client, the budget, the place table and the
 * health check stubbed.
 */
export async function createApiApp(
  store: MemoryStore,
  client: ReturnType<typeof fakeClient>,
  budget: ReturnType<typeof fakeBudget> = fakeBudget(),
  geo: ReturnType<typeof fakeGeo> = fakeGeo()
): Promise<{ app: INestApplication<App>; fetcher: CachedFetcher }> {
  const moduleRef = await Test.createTestingModule({ imports: [AppModule.forRoot(config)] })
    .overrideProvider(CACHE_STORE)
    .useValue(store)
    .overrideProvider(OpenMeteoClient)
    .useValue(client)
    .overrideProvider(BudgetService)
    .useValue(budget)
    .overrideProvider(GeoPlacesStore)
    .useValue(geo)
    .overrideProvider(DbHealth)
    .useValue({ check: () => Promise.resolve(true) })
    .compile()
  const app = moduleRef.createNestApplication<INestApplication<App>>()
  configureApp(app)
  await app.init()
  return { app, fetcher: app.get(CachedFetcher) }
}
