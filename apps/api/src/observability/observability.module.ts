import { Global, Module } from '@nestjs/common'
import { MetricsService } from './metrics.service.js'

/** One set of counters for the whole app. */
@Global()
@Module({ providers: [MetricsService], exports: [MetricsService] })
export class ObservabilityModule {}
