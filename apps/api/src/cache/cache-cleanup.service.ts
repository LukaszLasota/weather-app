import {
  Inject,
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit
} from '@nestjs/common'
import { BudgetService } from '../budget/budget.service.js'
import { CACHE_STORE, type CacheStore } from './cache-store.js'

export const CLEANUP_EVERY_MS = 3_600_000
/** The first run, so restarts more often than hourly do not skip cleaning. */
export const FIRST_CLEANUP_AFTER_MS = 60_000
/** Cache rows deleted per run; the rest wait for the next hour. */
const CACHE_ROWS_PER_RUN = 1000

/** Every hour: deletes cache entries past their stale time and old budget counters. */
@Injectable()
export class CacheCleanupService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(CacheCleanupService.name)
  private timer: NodeJS.Timeout | undefined
  private firstRun: NodeJS.Timeout | undefined

  constructor(
    @Inject(CACHE_STORE) private readonly store: CacheStore,
    private readonly budget: BudgetService
  ) {}

  onModuleInit(): void {
    this.firstRun = setTimeout(() => void this.run(), FIRST_CLEANUP_AFTER_MS)
    this.timer = setInterval(() => void this.run(), CLEANUP_EVERY_MS)
    // The process may exit while waiting for the next run.
    this.firstRun.unref()
    this.timer.unref()
  }

  onApplicationShutdown(): void {
    clearTimeout(this.firstRun)
    clearInterval(this.timer)
  }

  /** One cleanup run; failures only go to the log (the next run tries again). */
  async run(now = new Date()): Promise<void> {
    const [cache, budget] = await Promise.allSettled([
      this.store.deleteExpired(now, CACHE_ROWS_PER_RUN),
      this.budget.cleanup(now)
    ])
    if (cache.status === 'rejected')
      this.logger.warn(`Cache cleanup failed: ${nameOf(cache.reason)}`)
    if (budget.status === 'rejected')
      this.logger.warn(`Budget cleanup failed: ${nameOf(budget.reason)}`)
  }
}

function nameOf(err: unknown): string {
  return err instanceof Error ? err.name : 'unknown error'
}
