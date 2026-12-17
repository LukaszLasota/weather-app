import { Controller, Get, Query, Res } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { type ForecastQuery, type ForecastResponse, forecastQuerySchema } from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import { ApiOkBody, ApiSourceErrors } from '../docs/openapi.js'
import { ForecastService } from './forecast.service.js'

@ApiTags('forecast')
@Controller('forecast')
export class ForecastController {
  constructor(private readonly forecasts: ForecastService) {}

  /** GET /api/forecast?lat=&lon= */
  @Get()
  @ApiOperation({
    operationId: 'getForecast',
    summary: 'Current weather, 48 hours and 16 days for a point',
    description:
      'Coordinates are rounded to a 0.1° grid. `Cache-Control` is `public, max-age=<seconds until the data expires>`, or `no-cache` while stale data is served; `meta.stale` is then true (the source was down and cached data was served).'
  })
  @ApiOkBody('ForecastResponse', 'The forecast')
  @ApiSourceErrors()
  async get(
    @Query({ schema: forecastQuerySchema }) query: ForecastQuery,
    @Res({ passthrough: true }) res: ServerResponse
  ): Promise<ForecastResponse> {
    const { body, cacheControl } = await this.forecasts.forecast(query.lat, query.lon)
    res.setHeader('Cache-Control', cacheControl)
    return body
  }
}
