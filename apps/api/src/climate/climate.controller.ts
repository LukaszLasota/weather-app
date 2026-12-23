import { Controller, Get, Param, Query, Res } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type ClimateArchive,
  type ClimateArchiveList,
  type ClimateQuery,
  type ClimateResponse,
  type PlaceIdParams,
  climateQuerySchema,
  placeIdParamsSchema
} from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import {
  ApiInvalidQuery,
  ApiOkBody,
  ApiPlaceNotFound,
  ApiSourceErrors,
  ApiStorageErrors
} from '../docs/openapi.js'
import { ClimateArchiveService } from './climate-archive.service.js'
import { ClimateService } from './climate.service.js'

@ApiTags('climate')
@Controller('climate')
export class ClimateController {
  constructor(
    private readonly climate: ClimateService,
    private readonly archive: ClimateArchiveService
  ) {}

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

  /** GET /api/climate/archive */
  @Get('archive')
  @ApiOperation({
    operationId: 'getClimateArchives',
    summary: 'The cities with a climate archive from 1940 on',
    description:
      'The cities of the map, the most populous first. `ready` is true once every year is there; the archive is downloaded at night, about three cities a night. `Cache-Control` is `public, max-age=86400` when all are ready, else ten minutes.'
  })
  @ApiOkBody('ClimateArchiveList', 'The cities')
  @ApiStorageErrors()
  async archives(@Res({ passthrough: true }) res: ServerResponse): Promise<ClimateArchiveList> {
    const { body, cacheControl } = await this.archive.list()
    res.setHeader('Cache-Control', cacheControl)
    return body
  }

  /** GET /api/climate/archive/:id */
  @Get('archive/:id')
  @ApiOperation({
    operationId: 'getClimateArchive',
    summary: 'The climate of a city year by year since 1940',
    description:
      'From the ERA5 reanalysis of the 0.25° cell the city is in: each full year (mean temperature, the warmest, coldest and wettest day, precipitation), the trend of the yearly mean and the records of the whole archive. While years are missing the answer is `pending` with how many there are. `Cache-Control` is `public, max-age=86400` when it is ready, else ten minutes.'
  })
  @ApiOkBody('ClimateArchive', 'The archive, or how far its download is')
  @ApiInvalidQuery()
  @ApiPlaceNotFound('Not a city of the map (`place_not_found`)')
  @ApiStorageErrors()
  async city(
    @Param({ schema: placeIdParamsSchema }) params: PlaceIdParams,
    @Res({ passthrough: true }) res: ServerResponse
  ): Promise<ClimateArchive> {
    const { body, cacheControl } = await this.archive.city(params.id)
    res.setHeader('Cache-Control', cacheControl)
    return body
  }
}
