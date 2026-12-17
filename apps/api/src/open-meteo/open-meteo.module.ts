import { Module } from '@nestjs/common'
import { BudgetModule } from '../budget/budget.module.js'
import { BudgetService } from '../budget/budget.service.js'
import { MetricsService } from '../observability/metrics.service.js'
import { OpenMeteoClient } from './open-meteo.client.js'

/** The Open-Meteo client, counting its calls against the budget. */
@Module({
  imports: [BudgetModule],
  providers: [
    {
      provide: OpenMeteoClient,
      inject: [BudgetService, MetricsService],
      useFactory: (budget: BudgetService, metrics: MetricsService) =>
        new OpenMeteoClient(budget, metrics)
    }
  ],
  exports: [OpenMeteoClient]
})
export class OpenMeteoModule {}
