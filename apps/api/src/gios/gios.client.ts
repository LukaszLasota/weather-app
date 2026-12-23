import { Logger } from '@nestjs/common'
import { type AirStation, airIndexSchema, voivodeshipByName } from '@weatherhub/shared'
import { z } from 'zod'
import { fetchJson } from '../http/fetch-json.js'
import { SourceError } from '../http/source-error.js'
import { parseList } from '../source-data/parse-list.js'
import { warsawToUtc } from '../source-data/warsaw-time.js'

const GIOS = 'GIOŚ'
const BASE_URL = 'https://api.gios.gov.pl/pjp-api/v1/rest'
/** More than the 289 stations there are; the source gives 20 by default. */
const PAGE_SIZE = 500
/** Of 289 on 2026-12-23. Fewer are a cut list, or one of another shape: many places would lose theirs. */
export const FEWEST_STATIONS = 150
/** Nobody waits for these: they are collected every hour. */
export const GIOS_TIMEOUT_MS = 10_000

/** A station without its index. */
export type GiosStation = Omit<AirStation, 'reading'>
export type AirReading = NonNullable<AirStation['reading']>

const text = z.string().trim().min(1)
const degrees = (limit: number) => text.transform(Number).pipe(z.number().min(-limit).max(limit))

const stationSchema = z
  .looseObject({
    'Identyfikator stacji': z.number().int(),
    'Nazwa stacji': text,
    'WGS84 φ N': degrees(90),
    'WGS84 λ E': degrees(180),
    Województwo: z.string().nullish()
  })
  .transform((raw) => ({
    id: raw['Identyfikator stacji'],
    name: raw['Nazwa stacji'],
    latitude: raw['WGS84 φ N'],
    longitude: raw['WGS84 λ E'],
    voivodeship: voivodeshipByName(raw['Województwo'] ?? '')
  }))

const stationListSchema = z.object({
  'Lista stacji pomiarowych': z.array(z.unknown()),
  totalPages: z.number().optional()
})

// The index of the whole station ("st"); the ones by pollutant are not used.
const ID = 'Identyfikator stacji pomiarowej'
const VALUE = 'Wartość indeksu'
const MEASURED = 'Data danych źródłowych, z których policzono wartość indeksu dla wskaźnika st'
const indexAnswerSchema = z.object({
  AqIndex: z.looseObject({
    // Without an index every field is null, this one too, or the index is -1.
    [ID]: z.number().int().nullable(),
    [VALUE]: z.number().int().nullable(),
    [MEASURED]: z.string().nullable()
  })
})

/** GIOŚ's public API of air quality (https://powietrze.gios.gov.pl/pjp/content/api), without a key. */
export class GiosClient {
  private readonly logger = new Logger(GiosClient.name)

  constructor(
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs = GIOS_TIMEOUT_MS
  ) {}

  /** Every station. The source allows two such calls a minute. */
  async stations(): Promise<GiosStation[]> {
    const { data } = stationListSchema.safeParse(
      await this.get(`station/findAll?page=0&size=${PAGE_SIZE}`)
    )
    if (!data) throw new SourceError(GIOS, 'bad_response')
    const parsed = parseList(data['Lista stacji pomiarowych'], stationSchema)
    if (parsed.skipped > 0)
      this.logger.warn(
        `Left out ${parsed.skipped} stations, wrong in: ${parsed.wrongFields.join(', ')}`
      )
    // Such a list must not replace a good one.
    if (parsed.entries.length < FEWEST_STATIONS || parsed.skipped > parsed.entries.length / 2) {
      this.logger.warn(`Refused the stations: ${parsed.entries.length}, ${parsed.skipped} not read`)
      throw new SourceError(GIOS, 'bad_response')
    }
    if ((data.totalPages ?? 1) > 1) this.logger.warn('There are more stations than fit a page')
    return parsed.entries
  }

  /** The current index of a station; null when it has none. */
  async index(stationId: number): Promise<AirReading | null> {
    const { data } = indexAnswerSchema.safeParse(await this.get(`aqindex/getIndex/${stationId}`))
    if (!data || (data.AqIndex[ID] ?? stationId) !== stationId)
      throw new SourceError(GIOS, 'bad_response')
    const index = airIndexSchema.safeParse(data.AqIndex[VALUE])
    const measuredAt = warsawToUtc(data.AqIndex[MEASURED] ?? '')
    return index.success && measuredAt
      ? { index: index.data, measuredAt: measuredAt.toISOString() }
      : null
  }

  private get(path: string): Promise<unknown> {
    return fetchJson(GIOS, `${BASE_URL}/${path}`, this.timeoutMs, this.fetchFn)
  }
}
