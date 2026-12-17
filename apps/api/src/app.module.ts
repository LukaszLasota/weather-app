import { type DynamicModule, Module } from '@nestjs/common'
import { CacheModule } from './cache/cache.module.js'
import { APP_CONFIG } from './config/config.js'
import type { AppConfig } from './config/config.js'
import { DatabaseModule } from './db/database.module.js'
import { HealthController } from './health/health.controller.js'

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [DatabaseModule.forRoot(config.databaseUrl), CacheModule],
      controllers: [HealthController],
      providers: [{ provide: APP_CONFIG, useValue: config }]
    }
  }
}
