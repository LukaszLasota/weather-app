import { Logger } from '@nestjs/common'
import type { HydroWarning, MeteoWarning } from '@weatherhub/shared'
import { fetchJson } from '../http/fetch-json.js'
import { SourceError } from '../http/source-error.js'
import { type MeasuredGauge, parseGauges } from './gauges.js'
import type { ParsedList } from './parse-list.js'
import { parseHydroWarnings, parseMeteoWarnings } from './warnings.js'

const IMGW = 'IMGW'
const BASE_URL = 'https://danepubliczne.imgw.pl/api/data'
/** The two sentences IMGW requires wherever its data are shown, word for word. */
export const IMGW_CREDIT = [
  'Źródłem pochodzenia danych jest Instytut Meteorologii i Gospodarki Wodnej – Państwowy Instytut Badawczy',
  'Dane Instytutu Meteorologii i Gospodarki Wodnej – Państwowego Instytutu Badawczego zostały przetworzone'
] as const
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
    return this.list('warningsmeteo', parseMeteoWarnings)
  }

  /** The warnings about rivers IMGW publishes now, droughts included. */
  hydroWarnings(): Promise<HydroWarning[]> {
    return this.list('warningshydro', parseHydroWarnings)
  }

  /** The river gauges that have both a warning and an alarm level. */
  gauges(): Promise<MeasuredGauge[]> {
    return this.list('hydro', parseGauges)
  }

  private async list<T>(path: string, parse: (raw: unknown) => ParsedList<T> | null): Promise<T[]> {
    const raw = await fetchJson(IMGW, `${BASE_URL}/${path}`, this.timeoutMs, this.fetchFn)
    const parsed = parse(raw)
    if (!parsed) throw new SourceError(IMGW, 'bad_response')
    if (parsed.skipped > 0) {
      this.logger.warn(
        `Left out ${parsed.skipped} entries of ${path}, wrong in: ${parsed.wrongFields.join(', ')}`
      )
      // A list without a readable entry must not pass for "no warnings".
      if (parsed.entries.length === 0) throw new SourceError(IMGW, 'bad_response')
    }
    return parsed.entries
  }
}
