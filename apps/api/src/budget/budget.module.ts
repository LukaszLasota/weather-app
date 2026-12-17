import { Module } from '@nestjs/common'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { DRIZZLE } from '../db/database.module.js'
import { BudgetService } from './budget.service.js'

/** The Open-Meteo call budget, counted in the database. */
@Module({
  providers: [
    {
      provide: BudgetService,
      inject: [DRIZZLE],
      useFactory: (db: MySql2Database) => new BudgetService(db)
    }
  ],
  exports: [BudgetService]
})
export class BudgetModule {}
