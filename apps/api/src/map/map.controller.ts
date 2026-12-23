import { Controller, Get, Query, Res } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type MapCitiesQuery,
  type MapCitiesResponse,
  mapCitiesQuerySchema
} from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import { ApiOkBody, ApiSourceErrors } from '../docs/openapi.js'
import { MapService } from './map.service.js'

@ApiTags('map')
@Controller('map')
export class MapController {
  constructor(private readonly map: MapService) {}

  /** GET /api/map/cities?lang=pl|en */
  @Get('cities')
  @ApiOperation({
    operationId: 'getMapCities',
    summary: 'The hourly forecast at the 18 voivodeship capitals of Poland',
    description:
      'Temperature, precipitation and weather code by the hour, from the same cache as `GET /api/forecast`. A city without a forecast now has `forecast: null`; when no city has one, the answer is an error. A list holds 48 local hours from the one it was fetched in, so lists can start at different hours: match them by `time` and `utcOffsetSeconds`. `Cache-Control` is `public, max-age=<seconds until the first forecast expires>` (a minute at most when a city is missing), or `no-cache` while stale data is served.'
  })
  @ApiOkBody('MapCitiesResponse', 'The cities, most populous first')
  @ApiSourceErrors()
  async cities(
    @Query({ schema: mapCitiesQuerySchema }) query: MapCitiesQuery,
    @Res({ passthrough: true }) res: ServerResponse
  ): Promise<MapCitiesResponse> {
    const { body, cacheControl } = await this.map.cities(query.lang)
    res.setHeader('Cache-Control', cacheControl)
    return body
  }
}
