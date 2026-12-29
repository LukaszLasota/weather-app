import { type DynamicModule, Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import { ThrottlerModule } from '@nestjs/throttler'
import { AirStationsService } from './air/air-stations.service.js'
import { AirController } from './air/air.controller.js'
import { AirQuota, AirService } from './air/air.service.js'
import { AccountCleanup } from './auth/account-cleanup.js'
import { AuthModule } from './auth/auth.module.js'
import { BudgetModule } from './budget/budget.module.js'
import { CacheCleanupService } from './cache/cache-cleanup.service.js'
import { CacheModule } from './cache/cache.module.js'
import { ClimateNormalsStore } from './climate/climate-normals.store.js'
import { ClimateArchiveService } from './climate/climate-archive.service.js'
import { ClimatePreparer, ClimateQuota } from './climate/climate-preparer.js'
import { ClimateYearsStore } from './climate/climate-years.store.js'
import { ClimateController } from './climate/climate.controller.js'
import { CLIMATE_CLOCK, ClimateService } from './climate/climate.service.js'
import { PowerNormals } from './climate/power-normals.js'
import { PowerClient } from './climate/power.client.js'
import { BudgetService } from './budget/budget.service.js'
import { HOURLY_TASKS, HourlyCollector, type HourlyTask } from './collector/hourly-collector.js'
import { CountiesController } from './counties/counties.controller.js'
import { CountiesService } from './counties/counties.service.js'
import { APP_CONFIG } from './config/config.js'
import type { AppConfig } from './config/config.js'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { DRIZZLE, DatabaseModule } from './db/database.module.js'
import { ForecastController } from './forecast/forecast.controller.js'
import { ForecastService } from './forecast/forecast.service.js'
import { GeoPlacesStore } from './geo-places/geo-places.store.js'
import { GiosClient } from './gios/gios.client.js'
import { HealthController } from './health/health.controller.js'
import { IpThrottlerGuard } from './http/ip-throttler.guard.js'
import { NewPlacesQuota, SearchQuota } from './http/new-places-quota.js'
import { ImgwClient } from './imgw/imgw.client.js'
import { MapController } from './map/map.controller.js'
import { MapQuota, MapService } from './map/map.service.js'
import { ObservabilityModule } from './observability/observability.module.js'
import { StatusController } from './observability/status.controller.js'
import { OpenMeteoClient } from './open-meteo/open-meteo.client.js'
import { OpenMeteoModule } from './open-meteo/open-meteo.module.js'
import { PlacesController } from './places/places.controller.js'
import { PlacesService } from './places/places.service.js'
import type { PushSender } from './push/push-sender.js'
import { PushStore } from './push/push-store.js'
import { PUSH_SENDER, PushModule } from './push/push.module.js'
import { TomorrowNotifier, TomorrowQuota } from './push/tomorrow-notifier.js'
import { WarningNotifier } from './push/warning-notifier.js'
import { GaugeReadingsStore } from './rivers/gauge-readings.store.js'
import { RiversController } from './rivers/rivers.controller.js'
import { RiversService } from './rivers/rivers.service.js'
import { WarningsController } from './warnings/warnings.controller.js'
import { WarningsService } from './warnings/warnings.service.js'

/** Requests per client address per minute, for routes that may call the source. */
export const REQUESTS_PER_MINUTE = 60

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    // One module, imported twice: notifications need to know who is signed in.
    const auth = AuthModule.forRoot(config.auth)
    return {
      module: AppModule,
      imports: [
        ObservabilityModule,
        DatabaseModule.forRoot(config.databaseUrl),
        auth,
        PushModule.forRoot(config.push, auth),
        CacheModule,
        BudgetModule,
        OpenMeteoModule,
        // In memory: it keeps limiting when the database is down.
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: REQUESTS_PER_MINUTE }])
      ],
      controllers: [
        HealthController,
        StatusController,
        ForecastController,
        PlacesController,
        ClimateController,
        MapController,
        RiversController,
        AirController,
        CountiesController,
        WarningsController
      ],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: APP_GUARD, useClass: IpThrottlerGuard },
        // One quota for the whole app: forecast cells and place lookups share
        // it; searches have their own, higher one.
        { provide: NewPlacesQuota, useFactory: () => new NewPlacesQuota() },
        { provide: SearchQuota, useFactory: () => new SearchQuota() },
        {
          provide: GeoPlacesStore,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => new GeoPlacesStore(db)
        },
        {
          provide: ClimateNormalsStore,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => new ClimateNormalsStore(db)
        },
        {
          provide: ClimateYearsStore,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => new ClimateYearsStore(db)
        },
        // All visitors share the map's loads: a quota of its own.
        { provide: MapQuota, useFactory: () => new MapQuota() },
        // New climate cells cost about 400 calls each: a quota of their own.
        { provide: ClimateQuota, useFactory: () => new ClimateQuota() },
        {
          provide: ClimatePreparer,
          inject: [OpenMeteoClient, ClimateNormalsStore, BudgetService, ClimateQuota],
          useFactory: (
            client: OpenMeteoClient,
            store: ClimateNormalsStore,
            budget: BudgetService,
            quota: ClimateQuota
          ) => new ClimatePreparer(client, store, budget, quota)
        },
        { provide: CLIMATE_CLOCK, useValue: () => Date.now() },
        {
          provide: PowerNormals,
          inject: [ClimateNormalsStore],
          useFactory: (store: ClimateNormalsStore) => new PowerNormals(new PowerClient(), store)
        },
        { provide: AirQuota, useFactory: () => new AirQuota() },
        { provide: GiosClient, useFactory: () => new GiosClient() },
        { provide: ImgwClient, useFactory: () => new ImgwClient() },
        {
          provide: GaugeReadingsStore,
          inject: [DRIZZLE],
          useFactory: (db: MySql2Database) => new GaugeReadingsStore(db)
        },
        {
          provide: HOURLY_TASKS,
          inject: [
            RiversService,
            AirStationsService,
            AccountCleanup,
            WarningNotifier,
            TomorrowNotifier
          ],
          useFactory: (
            rivers: RiversService,
            air: AirStationsService,
            accounts: AccountCleanup,
            warnings: WarningNotifier,
            tomorrow: TomorrowNotifier
          ): HourlyTask[] => [
            { name: 'river levels', run: () => rivers.collect() },
            { name: 'air quality stations', run: () => air.collect() },
            { name: 'ended sessions and sign-ups', run: () => accounts.run() },
            { name: 'warnings to send', run: () => warnings.run(), often: true },
            { name: 'weather of tomorrow to send', run: () => tomorrow.run(), often: true }
          ]
        },
        { provide: TomorrowQuota, useFactory: () => new TomorrowQuota() },
        {
          provide: TomorrowNotifier,
          inject: [PushStore, PUSH_SENDER, ForecastService, TomorrowQuota],
          useFactory: (
            store: PushStore,
            send: PushSender | null,
            forecasts: ForecastService,
            quota: TomorrowQuota
          ) => new TomorrowNotifier(config.push, store, send, forecasts, quota)
        },
        {
          provide: WarningNotifier,
          inject: [PushStore, PUSH_SENDER, WarningsService, CountiesService],
          useFactory: (
            store: PushStore,
            send: PushSender | null,
            warnings: WarningsService,
            counties: CountiesService
          ) => new WarningNotifier(config.push, store, send, warnings, counties)
        },
        HourlyCollector,
        RiversService,
        AirStationsService,
        AirService,
        CountiesService,
        ForecastService,
        MapService,
        PlacesService,
        ClimateService,
        ClimateArchiveService,
        WarningsService,
        CacheCleanupService
      ]
    }
  }
}
