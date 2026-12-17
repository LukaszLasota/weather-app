import { Controller, Get, Query, Res } from '@nestjs/common'
import {
  type PlaceSearchQuery,
  type PlaceSearchResponse,
  placeSearchQuerySchema
} from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import { PlacesService } from './places.service.js'

@Controller('places')
export class PlacesController {
  constructor(private readonly places: PlacesService) {}

  /** GET /api/places/search?q=&lang=pl|en */
  @Get('search')
  async search(
    @Query({ schema: placeSearchQuerySchema }) query: PlaceSearchQuery,
    @Res({ passthrough: true }) res: ServerResponse
  ): Promise<PlaceSearchResponse> {
    const { body, cacheControl } = await this.places.search(query.q, query.lang)
    res.setHeader('Cache-Control', cacheControl)
    return body
  }
}
