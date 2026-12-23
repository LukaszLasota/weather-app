import { Controller, Get, Res } from '@nestjs/common'
import { ApiOperation, ApiTags } from '@nestjs/swagger'
import type { WarningsResponse } from '@weatherhub/shared'
import type { ServerResponse } from 'node:http'
import { ApiOkBody, ApiOpenSourceErrors } from '../docs/openapi.js'
import { IMGW_CREDIT } from '../imgw/imgw.client.js'
import { WarningsService } from './warnings.service.js'

@ApiTags('warnings')
@Controller('warnings')
export class WarningsController {
  constructor(private readonly warnings: WarningsService) {}

  /** GET /api/warnings */
  @Get()
  @ApiOperation({
    operationId: 'getWarnings',
    summary: 'The IMGW warnings for Poland, in force and announced',
    description:
      'Weather warnings by county (`meteo`, TERYT codes; see `GET /api/counties`) and warnings about rivers by catchment (`hydro`), with IMGW’s texts in Polish. **A list is `null` when it could not be fetched, which does not mean there are no warnings**; when neither could, the answer is an error. With `complete` false some of IMGW’s entries could not be read, so a warning may be missing: an empty list says “none” only with `complete` true. Warnings past their end are left out. A list older than 10 minutes (`stale`) is served only while IMGW does not answer, for 3 hours. `Cache-Control` is `public, max-age=<seconds, 10 minutes at most>` (a minute with a list missing), or `no-cache` while stale data is served.\n\n' +
      `${IMGW_CREDIT.join('. ')}.`
  })
  @ApiOkBody('WarningsResponse', 'The warnings')
  @ApiOpenSourceErrors()
  async get(@Res({ passthrough: true }) res: ServerResponse): Promise<WarningsResponse> {
    const { body, cacheControl } = await this.warnings.warnings()
    res.setHeader('Cache-Control', cacheControl)
    return body
  }
}
