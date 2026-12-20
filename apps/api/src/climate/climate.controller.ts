import { Controller, Get, Query, Res } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { type ClimateQuery, type ClimateResponse, climateQuerySchema } from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import { ApiOkBody, ApiSourceErrors } from '../docs/openapi.js'
import { ClimateService } from './climate.service.js'

@ApiTags('climate')
@Controller('climate')
export class ClimateController {
  constructor(private readonly climate: ClimateService) {}

  /** GET /api/climate?lat=&lon= */
  @Get()
  @ApiOperation({
    operationId: 'getClimate',
    summary: 'The last 30 days and the next 7 against the 1991–2020 normals',
    description:
      'Daily values (forecast grid, 0.1°) from 30 days ago to 7 days ahead, each with the normal of its calendar day from ERA5 (0.25° cells). A cell asked for the first time has no normals yet: `normals.status` is `preparing` while they are downloaded in the background (a few minutes), or `unavailable` with `retryAt` when they cannot be prepared now; `normal` is then null and `Cache-Control` is `no-store`. With normals, `Cache-Control` is `public, max-age=<seconds until the recent days expire>`.'
  })
  @ApiOkBody('ClimateResponse', 'The recent days and their normals')
  @ApiSourceErrors()
  async get(
    @Query({ schema: climateQuerySchema }) query: ClimateQuery,
    @Res({ passthrough: true }) res: ServerResponse
  ): Promise<ClimateResponse> {
    const { body, cacheControl } = await this.climate.climate(query.lat, query.lon)
    res.setHeader('Cache-Control', cacheControl)
    return body
  }
}
