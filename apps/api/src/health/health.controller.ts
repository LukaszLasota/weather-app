import { Controller, Get, Header, Inject, ServiceUnavailableException } from '@nestjs/common'
import { SkipThrottle } from '@nestjs/throttler'
import { healthFromDb } from '@weatherhub/shared'
import type { HealthResponse } from '@weatherhub/shared'
import { APP_CONFIG } from '../config/config.js'
import type { AppConfig } from '../config/config.js'
import { DbHealth } from '../db/db-health.js'
import { NO_STORE } from '../http/cache-headers.js'

// Monitoring and the deploy smoke test poll it; it never calls the source.
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly db: DbHealth,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  /** 200 when the database answers; 503 with the same body when it does not. */
  @Get()
  @Header('Cache-Control', NO_STORE)
  async check(): Promise<HealthResponse> {
    const dbUp = await this.db.check()
    const body = healthFromDb(dbUp, this.config.version, new Date())
    if (!dbUp) throw new ServiceUnavailableException(body)
    return body
  }
}
