import { Controller, Get, Query, Res } from '@nestjs/common'
import { type ForecastQuery, type ForecastResponse, forecastQuerySchema } from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import { ForecastService } from './forecast.service.js'

@Controller('forecast')
export class ForecastController {
  constructor(private readonly forecasts: ForecastService) {}

  /** GET /api/forecast?lat=&lon= */
  @Get()
  async get(
    @Query({ schema: forecastQuerySchema }) query: ForecastQuery,
    @Res({ passthrough: true }) res: ServerResponse
  ): Promise<ForecastResponse> {
    const { body, cacheControl } = await this.forecasts.forecast(query.lat, query.lon)
    res.setHeader('Cache-Control', cacheControl)
    return body
  }
}
