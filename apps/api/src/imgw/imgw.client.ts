import { Logger } from '@nestjs/common'
import type { HydroWarning, MeteoWarning } from '@weatherhub/shared'
import { fetchJson } from '../http/fetch-json.js'
import { SourceError } from '../http/source-error.js'
import { type ParsedWarnings, parseHydroWarnings, parseMeteoWarnings } from './warnings.js'

const IMGW = 'IMGW'
const BASE_URL = 'https://danepubliczne.imgw.pl/api/data'
/** Well under the 10 s after which the front end gives up on us. */
export const IMGW_TIMEOUT_MS = 6000

/** IMGW's public data (https://danepubliczne.imgw.pl/pl/apiinfo), without a key. */
export class ImgwClient {
  private readonly logger = new Logger(ImgwClient.name)

  constructor(
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs = IMGW_TIMEOUT_MS
  ) {}

  /** The weather warnings IMGW publishes now. */
  meteoWarnings(): Promise<MeteoWarning[]> {
    return this.warnings('warningsmeteo', parseMeteoWarnings)
  }

  /** The warnings about rivers IMGW publishes now, droughts included. */
  hydroWarnings(): Promise<HydroWarning[]> {
    return this.warnings('warningshydro', parseHydroWarnings)
  }

  private async warnings<T>(
    path: string,
    parse: (raw: unknown) => ParsedWarnings<T> | null
  ): Promise<T[]> {
    const raw = await fetchJson(IMGW, `${BASE_URL}/${path}`, this.timeoutMs, this.fetchFn)
    const parsed = parse(raw)
    if (!parsed) throw new SourceError(IMGW, 'bad_response')
    if (parsed.skipped > 0)
      this.logger.warn(`Left out ${parsed.skipped} entries of ${path}: not the shape we know`)
    return parsed.warnings
  }
}
