import type { INestApplication } from '@nestjs/common'
import { Test } from '@nestjs/testing'
import type request from 'supertest'
import { vi } from 'vitest'
import { AppModule } from '../src/app.module.js'
import { BUDGET_LIMITS } from '../src/budget/budget-windows.js'
import { BudgetService, type BudgetUsage } from '../src/budget/budget.service.js'
import { CACHE_STORE, type CacheStore, type StoredEntry } from '../src/cache/cache-store.js'
import { CachedFetcher } from '../src/cache/cached-fetcher.js'
import type { AirHour, ClimateNormal, ClimateYear } from '@weatherhub/shared'
import {
  type ClimateCell,
  ClimateNormalsStore,
  type ClimateSource
} from '../src/climate/climate-normals.store.js'
import { ClimatePreparer, ClimateQuota } from '../src/climate/climate-preparer.js'
import { ClimateYearsStore } from '../src/climate/climate-years.store.js'
import { datesAround, localDate } from '../src/climate/climate.service.js'
import { PowerNormals } from '../src/climate/power-normals.js'
import type { PowerClient } from '../src/climate/power.client.js'
import type { DailyValues } from '../src/climate/normals.js'
import type { AppConfig } from '../src/config/config.js'
import { configureApp } from '../src/configure-app.js'
import { DbHealth } from '../src/db/db-health.js'
import { GeoPlacesStore } from '../src/geo-places/geo-places.store.js'
import { GiosClient } from '../src/gios/gios.client.js'
import { ImgwClient, type WarningList } from '../src/imgw/imgw.client.js'
import { GaugeReadingsStore, type StoredReading } from '../src/rivers/gauge-readings.store.js'
import { mapCurrent, mapForecast, mapPlace, mapPlaces } from '../src/open-meteo/mappers.js'
import {
  AIR_HOURS,
  OpenMeteoClient,
  PlaceNotFoundError
} from '../src/open-meteo/open-meteo.client.js'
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
    airQuality: vi.fn<OpenMeteoClient['airQuality']>(() =>
      Promise.resolve(airHours(Math.floor(Date.now() / 3_600_000) * 3_600_000))
    ),
    /** Every day from `start` to `end` with the same values. */
    archiveDaily: vi.fn<OpenMeteoClient['archiveDaily']>((_lat, _lon, start, end) =>
      Promise.resolve(dailySeries(start, end))
    ),
    /** The 38 days around today in Kraków (UTC+1). */
    recentDaily: vi.fn<OpenMeteoClient['recentDaily']>((lat, lon) => {
      const dates = datesAround(localDate(new Date(), 3600)).slice(0, 38)
      return Promise.resolve({
        location: {
          latitude: lat,
          longitude: lon,
          elevation: 219,
          timezone: 'Europe/Warsaw',
          utcOffsetSeconds: 3600
        },
        days: dailySeries(dates[0]!, dates.at(-1)!)
      })
    }),
    /** Knows Kraków (3094802) only; any other id is not found. */
    getPlace: vi.fn<OpenMeteoClient['getPlace']>((id) =>
      id === 3094802
        ? Promise.resolve(mapPlace(fixture('get-place-krakow-pl')))
        : Promise.reject(new PlaceNotFoundError())
    )
  }
}

/** The hours of the air model from `start` (ms) on: an index of 20, one more each hour. */
export function airHours(start: number): AirHour[] {
  return Array.from({ length: AIR_HOURS }, (_, i) => ({
    time: new Date(start + i * 3_600_000).toISOString(),
    europeanAqi: 20 + i,
    pm25: 8.1,
    pm10: 12.4,
    no2: 10,
    o3: 41
  }))
}

/** Daily values from `start` to `end`: 4 °C at most, -2 °C at least, 1.5 mm, no snow. */
export function dailySeries(start: string, end: string): DailyValues[] {
  const days: DailyValues[] = []
  for (let t = Date.parse(start); t <= Date.parse(end); t += 86_400_000)
    days.push({
      date: new Date(t).toISOString().slice(0, 10),
      temperatureMax: 4,
      temperatureMin: -2,
      temperatureMean: 1,
      precipitation: 1.5,
      snowfall: 0
    })
  return days
}

/** A NASA POWER client that fails until a test gives it days (no network in tests). */
export function fakePower() {
  return {
    daily: vi.fn<PowerClient['daily']>(() => Promise.reject(new Error('no NASA POWER in tests')))
  }
}

/** A list as the IMGW client gives it, nothing in it unreadable. */
export const warningList = <T>(warnings: T[], complete = true): WarningList<T> => ({
  warnings,
  complete
})

/** An IMGW client without any warnings and gauges; tests give it theirs. */
export function fakeImgw() {
  return {
    meteoWarnings: vi.fn<ImgwClient['meteoWarnings']>(() => Promise.resolve(warningList([]))),
    hydroWarnings: vi.fn<ImgwClient['hydroWarnings']>(() => Promise.resolve(warningList([]))),
    gauges: vi.fn<ImgwClient['gauges']>(() => Promise.resolve([]))
  }
}

/** A GIOŚ client without any stations; tests give it theirs. */
export function fakeGios() {
  return {
    stations: vi.fn<GiosClient['stations']>(() => Promise.resolve([])),
    index: vi.fn<GiosClient['index']>(() => Promise.resolve(null))
  }
}

/** A ClimateNormalsStore in memory; `failRead` makes every read throw. */
export class MemoryNormals {
  readonly cells = new Map<string, ReadonlyMap<string, ClimateNormal>>()
  failRead: Error | undefined
  read(source: ClimateSource, cell: ClimateCell, monthDays: readonly string[]) {
    if (this.failRead) return Promise.reject(this.failRead)
    const normals = this.cells.get(`${source}:${cell.latitude}:${cell.longitude}`)
    return Promise.resolve(normals && monthDays.every((d) => normals.has(d)) ? normals : null)
  }
  write(source: ClimateSource, cell: ClimateCell, normals: ReadonlyMap<string, ClimateNormal>) {
    this.cells.set(`${source}:${cell.latitude}:${cell.longitude}`, normals)
    return Promise.resolve()
  }
}

/** A ClimateYearsStore in memory, by `latitude:longitude`; `fail` makes every call reject. */
export class MemoryYears {
  readonly cells = new Map<string, readonly ClimateYear[]>()
  fail: Error | undefined
  years(cell: ClimateCell) {
    if (this.fail) return Promise.reject(this.fail)
    return Promise.resolve(this.cells.get(`${cell.latitude}:${cell.longitude}`) ?? [])
  }
  yearsByCell() {
    if (this.fail) return Promise.reject(this.fail)
    return Promise.resolve(
      new Map([...this.cells].map(([cell, years]) => [cell, years.map(({ year }) => year)]))
    )
  }
}

/** A GaugeReadingsStore in memory; `fail` makes every call reject. */
export class MemoryReadings {
  rows: StoredReading[] = []
  fail: Error | undefined
  save(readings: readonly StoredReading[]) {
    return this.unlessDown(() => void this.rows.push(...readings))
  }
  between(from: Date, to: Date) {
    return this.unlessDown(() =>
      this.rows.filter(({ measuredAt }) => measuredAt >= from && measuredAt <= to)
    )
  }
  deleteBefore(time: Date) {
    return this.unlessDown(() => {
      this.rows = this.rows.filter(({ measuredAt }) => measuredAt >= time)
    })
  }
  private unlessDown<T>(result: () => T): Promise<T> {
    return this.fail ? Promise.reject(this.fail) : Promise.resolve(result())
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
  version: '9.9.9',
  auth: { state: 'off' },
  push: { state: 'off' }
}

/**
 * The real AppModule and app setup without a database or network: the cache
 * in memory, a fake Open-Meteo client, the budget, the place table, the
 * climate normals and archive, IMGW, GIOŚ, the gauge readings and the health
 * check stubbed.
 */
export async function createApiApp(
  store: MemoryStore,
  client: ReturnType<typeof fakeClient>,
  {
    budget = fakeBudget(),
    geo = fakeGeo(),
    normals = new MemoryNormals(),
    power = fakePower(),
    imgw = fakeImgw(),
    readings = new MemoryReadings(),
    gios = fakeGios(),
    years = new MemoryYears()
  }: {
    budget?: ReturnType<typeof fakeBudget>
    geo?: ReturnType<typeof fakeGeo>
    normals?: MemoryNormals
    power?: ReturnType<typeof fakePower>
    imgw?: ReturnType<typeof fakeImgw>
    readings?: MemoryReadings
    gios?: ReturnType<typeof fakeGios>
    years?: MemoryYears
  } = {}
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
    .overrideProvider(ClimateNormalsStore)
    .useValue(normals)
    .overrideProvider(ClimateYearsStore)
    .useValue(years)
    .overrideProvider(PowerNormals)
    .useFactory({
      inject: [ClimateNormalsStore],
      factory: (s: ClimateNormalsStore) => new PowerNormals(power as unknown as PowerClient, s)
    })
    // Its waits (budget windows, retries) take no time here.
    .overrideProvider(ClimatePreparer)
    .useFactory({
      inject: [OpenMeteoClient, ClimateNormalsStore, BudgetService, ClimateQuota],
      factory: (c: OpenMeteoClient, s: ClimateNormalsStore, b: BudgetService, q: ClimateQuota) =>
        new ClimatePreparer(
          c,
          s,
          b,
          q,
          () => Date.now(),
          () => Promise.resolve()
        )
    })
    .overrideProvider(ImgwClient)
    .useValue(imgw)
    .overrideProvider(GiosClient)
    .useValue(gios)
    .overrideProvider(GaugeReadingsStore)
    .useValue(readings)
    .overrideProvider(DbHealth)
    .useValue({ check: () => Promise.resolve(true) })
    .compile()
  const app = moduleRef.createNestApplication<INestApplication<App>>()
  configureApp(app)
  await app.init()
  return { app, fetcher: app.get(CachedFetcher) }
}
