import { Controller, Get, Query, Res } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import {
  type AirQuery,
  type AirResponse,
  type AirStationsResponse,
  airQuerySchema
} from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import { ApiOkBody, ApiOpenSourceErrors, ApiSourceErrors } from '../docs/openapi.js'
import { AirService } from './air.service.js'

const STATIONS =
  'The index of a station is the Polish one, from 0 (very good) to 5 (very bad), collected about once an hour; `reading` is `null` when GIOŚ gives none or it is older than 4 hours. Source: Główny Inspektorat Ochrony Środowiska (GIOŚ), not verified.'

@ApiTags('air')
@Controller('air')
export class AirController {
  constructor(private readonly air: AirService) {}

  /** GET /api/air?lat=&lon= */
  @Get()
  @ApiOperation({
    operationId: 'getAir',
    summary: 'Air quality at a point: the model and the nearest station',
    description: `\`model\` is the current hour of the CAMS forecast for the 0.1° cell of the point, anywhere in the world, with the European index (0 is the best, over 100 extremely poor). \`hours\` has the same index for each of the next 48 hours: fewer from an old entry, none without \`model\`. \`station\` is the nearest GIOŚ station in Poland with an index, 10 km away at most. A part that could not be fetched is \`null\`; without either the answer is an error. ${STATIONS}`
  })
  @ApiOkBody('AirResponse', 'The model and the station')
  @ApiSourceErrors()
  async get(
    @Query({ schema: airQuerySchema }) { lat, lon }: AirQuery,
    @Res({ passthrough: true }) res: ServerResponse
  ): Promise<AirResponse> {
    const { body, cacheControl } = await this.air.air(lat, lon)
    res.setHeader('Cache-Control', cacheControl)
    return body
  }

  /** GET /api/air/stations */
  @Get('stations')
  @ApiOperation({
    operationId: 'getAirStations',
    summary: 'Air quality stations in Poland',
    description: `Every GIOŚ station. ${STATIONS}`
  })
  @ApiOkBody('AirStationsResponse', 'The stations')
  @ApiOpenSourceErrors()
  async stations(@Res({ passthrough: true }) res: ServerResponse): Promise<AirStationsResponse> {
    const { body, cacheControl } = await this.air.stations()
    res.setHeader('Cache-Control', cacheControl)
    return body
  }
}
