import { Logger } from '@nestjs/common'
import type { HydroWarning, MeteoWarning } from '@weatherhub/shared'
import { fetchJson } from '../http/fetch-json.js'
import { SourceError } from '../http/source-error.js'
import { type MeasuredGauge, parseGauges } from './gauges.js'
import type { ParsedList } from '../source-data/parse-list.js'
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

/** IMGW has some 600 gauges with both levels: far fewer are a cut list, or one of another shape. */
export const FEWEST_GAUGES = 300

/** The warnings of one kind; not `complete` when some of what IMGW sent could not be read. */
export interface WarningList<T> {
  warnings: T[]
  complete: boolean
}

/** IMGW's public data (https://danepubliczne.imgw.pl/pl/apiinfo), without a key. */
export class ImgwClient {
  private readonly logger = new Logger(ImgwClient.name)

  constructor(
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs = IMGW_TIMEOUT_MS
  ) {}

  /** The weather warnings IMGW publishes now. */
  meteoWarnings(): Promise<WarningList<MeteoWarning>> {
    return this.warnings('warningsmeteo', parseMeteoWarnings)
  }

  /** The warnings about rivers IMGW publishes now, droughts included. */
  hydroWarnings(): Promise<WarningList<HydroWarning>> {
    return this.warnings('warningshydro', parseHydroWarnings)
  }

  /** The river gauges that have both a warning and an alarm level. */
  async gauges(): Promise<MeasuredGauge[]> {
    const { entries, skipped, partial } = await this.list('hydro', parseGauges)
    const unread = skipped + partial
    // Such a list must not replace a good one: rivers would seem to have no gauges.
    if (entries.length < FEWEST_GAUGES || unread > entries.length / 2) {
      this.logger.warn(`Refused the gauges: ${entries.length}, ${unread} entries not read in full`)
      throw new SourceError(IMGW, 'bad_response')
    }
    return entries
  }

  private async warnings<T>(
    path: string,
    parse: (raw: unknown) => ParsedList<T> | null
  ): Promise<WarningList<T>> {
    const { entries, skipped, partial } = await this.list(path, parse)
    return { warnings: entries, complete: skipped === 0 && partial === 0 }
  }

  private async list<T>(
    path: string,
    parse: (raw: unknown) => ParsedList<T> | null
  ): Promise<ParsedList<T>> {
    const raw = await fetchJson(IMGW, `${BASE_URL}/${path}`, this.timeoutMs, this.fetchFn)
    const parsed = parse(raw)
    if (!parsed) throw new SourceError(IMGW, 'bad_response')
    const { entries, skipped, partial, wrongFields } = parsed
    if (skipped > 0 || partial > 0) {
      this.logger.warn(
        `Of ${path} left out ${skipped} entries, ${partial} read only in part, wrong in: ${wrongFields.join(', ')}`
      )
    }
    // A list without a readable entry must not pass for "no warnings".
    if (skipped > 0 && entries.length === 0) throw new SourceError(IMGW, 'bad_response')
    return parsed
  }
}
