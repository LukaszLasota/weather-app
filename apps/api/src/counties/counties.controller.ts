import { Controller, Get, Header, Query } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import { type CountiesQuery, type CountiesResponse, countiesQuerySchema } from '@weatherhub/shared'
import { ApiInvalidQuery, ApiOkBody, ApiThrottled } from '../docs/openapi.js'
import { CountiesService } from './counties.service.js'

@ApiTags('warnings')
@Controller('counties')
export class CountiesController {
  constructor(private readonly counties: CountiesService) {}

  /** GET /api/counties?lat=…,…&lon=…,… */
  @Get()
  @ApiOperation({
    operationId: 'getCounties',
    summary: 'The Polish counties (powiaty) points are in',
    description:
      'For matching places with the warnings, which IMGW issues for counties. From the State Register of Borders, simplified: a point within about 200 m of a border can get the neighbour. A point up to 500 m outside them all, at sea or just across the border, gets the nearest one; `null` for a point farther away.'
  })
  @ApiOkBody('CountiesResponse', 'One county or null for each point, in the order asked')
  @ApiInvalidQuery()
  @ApiThrottled()
  // The borders change once a year at most.
  @Header('Cache-Control', 'public, max-age=86400')
  get(@Query({ schema: countiesQuerySchema }) { lat, lon }: CountiesQuery): CountiesResponse {
    return { counties: lat.map((latitude, i) => this.counties.at(latitude, lon[i]!)) }
  }
}
