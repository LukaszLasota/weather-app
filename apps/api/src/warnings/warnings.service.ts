import { Injectable, Logger } from '@nestjs/common'
import {
  type HydroWarning,
  type MeteoWarning,
  type WarningsResponse,
  hydroWarningSchema,
  meteoWarningSchema
} from '@weatherhub/shared'
import { z } from 'zod'
import { type CachePolicy, type CachedResult, CachedFetcher } from '../cache/cached-fetcher.js'
import { cacheControl } from '../http/cache-headers.js'
import { SourceError } from '../http/source-error.js'
import { ImgwClient } from '../imgw/imgw.client.js'
import { MetricsService } from '../observability/metrics.service.js'

/** A warning can come at any time; one hours old may no longer hold. */
export const WARNINGS_POLICY: CachePolicy = { freshMs: 10 * 60_000, staleMs: 3 * 3_600_000 }
/** After a failed fetch the source is left alone for this long. */
export const FAILURE_PAUSE_MS = 60_000
/** How long an answer with one of the lists missing may be cached. */
export const PARTIAL_MAX_AGE_SECONDS = 60

export interface WarningsResult {
  body: WarningsResponse
  cacheControl: string
}

type Outcome<T> = { ok: true; result: CachedResult<T[]> } | { ok: false; error: unknown }

@Injectable()
export class WarningsService {
  private readonly logger = new Logger(WarningsService.name)
  private readonly pausedUntil = new Map<string, number>()

  constructor(
    private readonly fetcher: CachedFetcher,
    private readonly client: ImgwClient,
    private readonly metrics: MetricsService
  ) {}

  /**
   * Both lists, without the warnings past their end. A list that cannot be
   * had is null; without either, the first error is thrown.
   */
  async warnings(): Promise<WarningsResult> {
    const [meteo, hydro] = await Promise.all([
      this.read<MeteoWarning>('meteo', meteoWarningSchema, () => this.client.meteoWarnings()),
      this.read<HydroWarning>('hydro', hydroWarningSchema, () => this.client.hydroWarnings())
    ])
    if (!meteo.ok && !hydro.ok) throw meteo.error
    for (const outcome of [meteo, hydro])
      // The name only, as in ApiExceptionFilter.
      if (!outcome.ok) this.logger.warn(`One list missing: ${(outcome.error as Error).name}`)

    const now = new Date()
    const results = [meteo, hydro].flatMap((outcome) => (outcome.ok ? [outcome.result] : []))
    return {
      body: { meteo: part(meteo, now), hydro: part(hydro, now) },
      cacheControl: cacheControl(
        results,
        now,
        results.length < 2 ? PARTIAL_MAX_AGE_SECONDS : undefined
      )
    }
  }

  private async read<T>(
    kind: 'meteo' | 'hydro',
    schema: z.ZodType<T>,
    load: () => Promise<T[]>
  ): Promise<Outcome<T>> {
    try {
      const result = await this.metrics.track(
        'warnings',
        this.fetcher.get(
          `warnings-${kind}:v1`,
          z.array(schema),
          WARNINGS_POLICY,
          async () => {
            try {
              return await load()
            } catch (error) {
              this.pausedUntil.set(kind, Date.now() + FAILURE_PAUSE_MS)
              throw error
            }
          },
          {
            // Without it, every visitor would wait for a source that is down.
            beforeLoad: () => {
              if (Date.now() < (this.pausedUntil.get(kind) ?? 0))
                throw new SourceError('IMGW', 'unavailable')
            },
            label: `warnings-${kind}`
          }
        )
      )
      return { ok: true, result }
    } catch (error) {
      return { ok: false, error }
    }
  }
}

function part<T extends { to: string | null }>(outcome: Outcome<T>, now: Date) {
  if (!outcome.ok) return null
  const { value, fetchedAt, freshUntil, stale } = outcome.result
  return {
    fetchedAt: fetchedAt.toISOString(),
    // Read as fresh, it can expire while the other list is loading.
    stale: stale || freshUntil <= now,
    warnings: value.filter(({ to }) => to === null || Date.parse(to) > now.getTime())
  }
}
