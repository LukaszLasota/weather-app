import { type DynamicModule, Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import { ThrottlerModule } from '@nestjs/throttler'
import { BudgetModule } from './budget/budget.module.js'
import { CacheCleanupService } from './cache/cache-cleanup.service.js'
import { CacheModule } from './cache/cache.module.js'
import { APP_CONFIG } from './config/config.js'
import type { AppConfig } from './config/config.js'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { DRIZZLE, DatabaseModule } from './db/database.module.js'
import { ForecastController } from './forecast/forecast.controller.js'
import { ForecastService } from './forecast/forecast.service.js'
import { GeoPlacesStore } from './geo-places/geo-places.store.js'
import { HealthController } from './health/health.controller.js'
import { IpThrottlerGuard } from './http/ip-throttler.guard.js'
import { NewPlacesQuota, SearchQuota } from './http/new-places-quota.js'
import { ObservabilityModule } from './observability/observability.module.js'
import { StatusController } from './observability/status.controller.js'
import { OpenMeteoModule } from './open-meteo/open-meteo.module.js'
import { PlacesController } from './places/places.controller.js'
import { PlacesService } from './places/places.service.js'

/** Requests per client address per minute, for routes that may call the source. */
export const REQUESTS_PER_MINUTE = 60

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        ObservabilityModule,
        DatabaseModule.forRoot(config.databaseUrl),
        CacheModule,
        BudgetModule,
        OpenMeteoModule,
        // In memory: it keeps limiting when the database is down.
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: REQUESTS_PER_MINUTE }])
      ],
      controllers: [HealthController, StatusController, ForecastController, PlacesController],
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
        ForecastService,
        PlacesService,
        CacheCleanupService
      ]
    }
  }
}
