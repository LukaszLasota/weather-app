import { type DynamicModule, Module } from '@nestjs/common'
import { APP_GUARD } from '@nestjs/core'
import { ThrottlerModule } from '@nestjs/throttler'
import { CacheModule } from './cache/cache.module.js'
import { APP_CONFIG } from './config/config.js'
import type { AppConfig } from './config/config.js'
import { DatabaseModule } from './db/database.module.js'
import { HealthController } from './health/health.controller.js'
import { IpThrottlerGuard } from './http/ip-throttler.guard.js'

/** Requests per client address per minute, for routes that may call the source. */
export const REQUESTS_PER_MINUTE = 60

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [
        DatabaseModule.forRoot(config.databaseUrl),
        CacheModule,
        // In memory: it keeps limiting when the database is down.
        ThrottlerModule.forRoot([{ ttl: 60_000, limit: REQUESTS_PER_MINUTE }])
      ],
      controllers: [HealthController],
      providers: [
        { provide: APP_CONFIG, useValue: config },
        { provide: APP_GUARD, useClass: IpThrottlerGuard }
      ]
    }
  }
}
