import { Controller, Get, Query, Res } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type PlaceSearchQuery,
  type PlaceSearchResponse,
  placeSearchQuerySchema
} from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import { ApiOkBody, ApiSourceErrors } from '../docs/openapi.js'
import { PlacesService } from './places.service.js'

@ApiTags('places')
@Controller('places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  /** GET /api/places/search?q=&lang=pl|en */
  @Get('search')
  @ApiOperation({
    operationId: 'searchPlaces',
    summary: 'Places matching a name',
    description:
      'Names from GeoNames in Polish or English; an empty list when nothing matches. `Cache-Control` is `public, max-age=<seconds, a day at most>`, or `no-cache` while stale data is served.'
  })
  @ApiOkBody('PlaceSearchResponse', 'Matching places, best first')
  @ApiSourceErrors()
  async search(
    @Query({ schema: placeSearchQuerySchema }) query: PlaceSearchQuery,
    @Res({ passthrough: true }) res: ServerResponse
  ): Promise<PlaceSearchResponse> {
    const { body, cacheControl } = await this.places.search(query.q, query.lang)
    res.setHeader('Cache-Control', cacheControl)
    return body
  }
}
