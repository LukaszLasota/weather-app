import { Injectable, Logger } from '@nestjs/common'
import type { MeteoWarning, WarningsResponse } from '@weatherhub/shared'
import type { CachePolicy, CachedResult } from '../cache/cached-fetcher.js'
import { HeldValue } from '../cache/held-value.js'
import { cacheControl } from '../http/cache-headers.js'
import { SourceError } from '../http/source-error.js'
import { ImgwClient, type WarningList } from '../imgw/imgw.client.js'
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

type Outcome<T> = { ok: true; result: CachedResult<WarningList<T>> } | { ok: false; error: unknown }

@Injectable()
export class WarningsService {
  private readonly logger = new Logger(WarningsService.name)
  // In memory, not in the database: warnings then do not depend on it.
  private readonly meteo
  private readonly hydro

  constructor(
    client: ImgwClient,
    private readonly metrics: MetricsService
  ) {
    this.meteo = this.held('weather', () => client.meteoWarnings())
    this.hydro = this.held('river', () => client.hydroWarnings())
  }

  /**
   * Both lists, without the warnings past their end. A list that cannot be
   * had is null; without either, the first error is thrown.
   */
  async warnings(): Promise<WarningsResult> {
    const [meteo, hydro] = await Promise.all([this.read(this.meteo), this.read(this.hydro)])
    if (!meteo.ok && !hydro.ok) throw meteo.error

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

  /** The weather warnings alone, for our own use; null when they cannot be had. */
  async weather(): Promise<MeteoWarning[] | null> {
    try {
      return (await this.meteo.get()).value.warnings
    } catch {
      // Logged where it was fetched.
      return null
    }
  }

  /** A list held in memory, each failed fetch logged once. */
  private held<T>(name: string, load: () => Promise<WarningList<T>>): HeldValue<WarningList<T>> {
    const logged = async () => {
      try {
        return await load()
      } catch (error) {
        const message = `Could not fetch the ${name} warnings`
        if (error instanceof SourceError) this.logger.warn(`${message}: ${error.message}`)
        // Not the source's fault: a bug of ours, so with its stack.
        else this.logger.error(message, error instanceof Error ? error.stack : undefined)
        throw error
      }
    }
    return new HeldValue(logged, WARNINGS_POLICY, FAILURE_PAUSE_MS)
  }

  private async read<T>(list: HeldValue<WarningList<T>>): Promise<Outcome<T>> {
    try {
      return { ok: true, result: await this.metrics.track('warnings', list.get()) }
    } catch (error) {
      return { ok: false, error }
    }
  }
}

function part<T extends { to: string | null }>(outcome: Outcome<T>, now: Date) {
  if (!outcome.ok) return null
  const { value, fetchedAt, stale } = outcome.result
  return {
    fetchedAt: fetchedAt.toISOString(),
    stale,
    complete: value.complete,
    warnings: value.warnings.filter(({ to }) => to === null || Date.parse(to) > now.getTime())
  }
}
