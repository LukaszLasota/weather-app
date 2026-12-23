import { Controller, Get, Query, Res } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type NearestGaugeQuery,
  type NearestGaugeResponse,
  type RiversResponse,
  nearestGaugeQuerySchema
} from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import { ApiInvalidQuery, ApiOkBody, ApiOpenSourceErrors } from '../docs/openapi.js'
import { IMGW_CREDIT } from '../imgw/imgw.client.js'
import { RiversService } from './rivers.service.js'

const ABOUT =
  'Levels are in cm on the gauge’s own scale, which is not the depth of the river. `reading` is `null` without a measurement from the last 3 hours; its `change24h` compares it with our own reading of 20 to 28 hours earlier, and is `null` without one. Measurements older than 10 minutes (`stale`) are served only while IMGW does not answer, for 3 hours. `Cache-Control` is `public, max-age=<seconds, 10 minutes at most>` (a minute when the changes could not be read), or `no-cache` while stale data is served.\n\n' +
  `${IMGW_CREDIT.join('. ')}.`

@ApiTags('rivers')
@Controller('rivers')
export class RiversController {
  constructor(private readonly rivers: RiversService) {}

  /** GET /api/rivers */
  @Get()
  @ApiOperation({
    operationId: 'getRivers',
    summary: 'River levels in Poland',
    description: `The IMGW river gauges that have both a warning and an alarm level. ${ABOUT}`
  })
  @ApiOkBody('RiversResponse', 'The gauges')
  @ApiOpenSourceErrors()
  async all(@Res({ passthrough: true }) res: ServerResponse): Promise<RiversResponse> {
    const { body, cacheControl } = await this.rivers.all()
    res.setHeader('Cache-Control', cacheControl)
    return body
  }

  /** GET /api/rivers/nearest?lat=&lon= */
  @Get('nearest')
  @ApiOperation({
    operationId: 'getNearestGauge',
    summary: 'The river gauge nearest to a point',
    description: `The nearest gauge of \`GET /api/rivers\` with a measurement, or else the nearest one, 20 km away at most in a straight line; \`gauge\` is \`null\` when there is none. ${ABOUT}`
  })
  @ApiOkBody('NearestGaugeResponse', 'The gauge, or null')
  @ApiInvalidQuery()
  @ApiOpenSourceErrors()
  async nearest(
    @Query({ schema: nearestGaugeQuerySchema }) { lat, lon }: NearestGaugeQuery,
    @Res({ passthrough: true }) res: ServerResponse
  ): Promise<NearestGaugeResponse> {
    const { body, cacheControl } = await this.rivers.nearest(lat, lon)
    res.setHeader('Cache-Control', cacheControl)
    return body
  }
}
