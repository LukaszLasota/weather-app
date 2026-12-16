import { type DynamicModule, Module } from '@nestjs/common'
import { APP_CONFIG } from './config/config.js'
import type { AppConfig } from './config/config.js'
import { DatabaseModule } from './db/database.module.js'
import { HealthController } from './health/health.controller.js'

@Module({})
export class AppModule {
  static forRoot(config: AppConfig): DynamicModule {
    return {
      module: AppModule,
      imports: [DatabaseModule.forRoot(config.databaseUrl)],
      controllers: [HealthController],
      providers: [{ provide: APP_CONFIG, useValue: config }]
    }
  }
}
