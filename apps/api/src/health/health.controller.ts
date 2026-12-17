import { Controller, Get, Header, Inject, ServiceUnavailableException } from '@nestjs/common'
import { ApiOkResponse, ApiOperation, ApiResponse, ApiTags } from '@nestjs/swagger'
import { SkipThrottle } from '@nestjs/throttler'
import { healthFromDb } from '@weatherhub/shared'
import type { HealthResponse } from '@weatherhub/shared'
import { APP_CONFIG } from '../config/config.js'
import type { AppConfig } from '../config/config.js'
import { DbHealth } from '../db/db-health.js'
import { NO_STORE } from '../http/cache-headers.js'

// Monitoring and the deploy smoke test poll it; it never calls the source.
@SkipThrottle()
@ApiTags('health')
@Controller('health')
export class HealthController {
  constructor(
    private readonly db: DbHealth,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  /** 200 when the database answers; 503 with the same body when it does not. */
  @Get()
  @ApiOperation({ operationId: 'getHealth', summary: 'Whether the API and its database answer' })
  @ApiOkResponse({ description: '`status: ok`, the database answers' })
  @ApiResponse({ status: 503, description: '`status: degraded`, the database does not answer' })
  @Header('Cache-Control', NO_STORE)
  async check(): Promise<HealthResponse> {
    const dbUp = await this.db.check()
    const body = healthFromDb(dbUp, this.config.version, new Date())
    if (!dbUp) throw new ServiceUnavailableException(body)
    return body
  }
}
