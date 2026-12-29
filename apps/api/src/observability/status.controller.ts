import { Controller, Get, Header, Inject } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import type { StatusResponse } from '@weatherhub/shared'
import { type BudgetUsage, BudgetService } from '../budget/budget.service.js'
import { APP_CONFIG, type AppConfig } from '../config/config.js'
import { StorageUnavailableError } from '../db/storage-error.js'
import { ApiOkBody, ApiThrottled } from '../docs/openapi.js'
import { NO_STORE } from '../http/cache-headers.js'
import { MetricsService } from './metrics.service.js'

const MB = 1024 * 1024

// Unlike /api/health it reads the database, so the per-address limit counts it.
@ApiTags('status')
@Controller('status')
export class StatusController {
  constructor(
    private readonly metrics: MetricsService,
    private readonly budget: BudgetService,
    @Inject(APP_CONFIG) private readonly config: AppConfig
  ) {}

  /** GET /api/status */
  @Get()
  @ApiOperation({
    operationId: 'getStatus',
    summary: 'Cache, source and budget counters of the running process',
    description:
      "Counters start at zero when the process starts. Per kind of cache entry: `hit`, `stale` and `miss` (loaded from the source) were served; `refused` were not because our limits said no (the call budget, a 429 from the source or the block it set, the client's new-places or search quota); `error` were not because the source or the database failed. `upstream.calls` counts finished calls to Open-Meteo; one that got a 429 counts in `upstream.errors` too. `budget` and `blockedUntil` are null when the database does not answer; the status is still 200."
  })
  @ApiOkBody('StatusResponse', 'The status')
  @ApiThrottled()
  @Header('Cache-Control', NO_STORE)
  async status(): Promise<StatusResponse> {
    const usage = await this.budgetUsage()
    const { cache, upstream } = this.metrics.snapshot()
    return {
      version: this.config.version,
      accounts: this.config.auth.state,
      notifications: this.config.push.state,
      uptimeSeconds: Math.floor(process.uptime()),
      memoryRssMb: Math.round((process.memoryUsage.rss() / MB) * 10) / 10,
      cache,
      upstream,
      budget: usage?.windows ?? null,
      blockedUntil: usage?.blockedUntil?.toISOString() ?? null
    }
  }

  private async budgetUsage(): Promise<BudgetUsage | null> {
    try {
      return await this.budget.usage(new Date())
    } catch (err) {
      if (err instanceof StorageUnavailableError) return null
      throw err
    }
  }
}
