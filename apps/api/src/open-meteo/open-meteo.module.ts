import { Module } from '@nestjs/common'
import { BudgetModule } from '../budget/budget.module.js'
import { BudgetService } from '../budget/budget.service.js'
import { OpenMeteoClient } from './open-meteo.client.js'

/** The Open-Meteo client, counting its calls against the budget. */
@Module({
  imports: [BudgetModule],
  providers: [
    {
      provide: OpenMeteoClient,
      inject: [BudgetService],
      useFactory: (budget: BudgetService) => new OpenMeteoClient(budget)
    }
  ],
  exports: [OpenMeteoClient]
})
export class OpenMeteoModule {}
