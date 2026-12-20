import { Controller, Get, Param, Query, Res } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type Place,
  type PlaceIdParams,
  type PlaceLookupQuery,
  type PlaceNearestQuery,
  type PlaceSearchQuery,
  type PlaceSearchResponse,
  placeIdParamsSchema,
  placeLookupQuerySchema,
  placeNearestQuerySchema,
  placeSearchQuerySchema
} from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import { ApiOkBody, ApiPlaceNotFound, ApiSourceErrors } from '../docs/openapi.js'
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

  /** GET /api/places/nearest?lat=&lon=&lang=pl|en. Declared before `:id`, like `search`. */
  @Get('nearest')
  @ApiOperation({
    operationId: 'getNearestPlace',
    summary: 'The place nearest to a point',
    description:
      'The GeoNames place (a town or village) nearest to the point, 5 km away at most, in the same shape as `GET /api/places/{id}`; 404 `place_not_found` when there is none that near. `Cache-Control` as for the place by id.'
  })
  @ApiOkBody('Place', 'The nearest place')
  @ApiPlaceNotFound('No place within 5 km of the point (`place_not_found`)')
  @ApiSourceErrors()
  async nearest(
    @Query({ schema: placeNearestQuerySchema }) query: PlaceNearestQuery,
    @Res({ passthrough: true }) res: ServerResponse
  ): Promise<Place> {
    const { body, cacheControl } = await this.places.nearest(query.lat, query.lon, query.lang)
    res.setHeader('Cache-Control', cacheControl)
    return body
  }

  /** GET /api/places/:id?lang=pl|en. Declared after `search`, which it would otherwise match. */
  @Get(':id')
  @ApiOperation({
    operationId: 'getPlace',
    summary: 'A place by its GeoNames id',
    description:
      'The place in Polish or English, e.g. for a page address that holds the id. `Cache-Control` is `public, max-age=<seconds, a day at most>`, or `no-cache` while stale data is served.'
  })
  @ApiOkBody('Place', 'The place')
  @ApiPlaceNotFound()
  @ApiSourceErrors()
  async lookup(
    @Param({ schema: placeIdParamsSchema }) params: PlaceIdParams,
    @Query({ schema: placeLookupQuerySchema }) query: PlaceLookupQuery,
    @Res({ passthrough: true }) res: ServerResponse
  ): Promise<Place> {
    const { body, cacheControl } = await this.places.lookup(params.id, query.lang)
    res.setHeader('Cache-Control', cacheControl)
    return body
  }
}
