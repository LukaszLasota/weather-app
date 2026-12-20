import { Injectable } from '@nestjs/common'
import {
  type Language,
  type Place,
  type PlaceSearchResponse,
  placeSchema,
  stripInvisible
} from '@weatherhub/shared'
import { z } from 'zod'
import { type CachePolicy, CachedFetcher } from '../cache/cached-fetcher.js'
import { GeoPlacesStore } from '../geo-places/geo-places.store.js'
import { cacheControl } from '../http/cache-headers.js'
import { NewPlacesQuota, SearchQuota, onceForRequest } from '../http/new-places-quota.js'
import { currentRequest } from '../http/request-context.js'
import { MetricsService } from '../observability/metrics.service.js'
import { OpenMeteoClient, PlaceNotFoundError } from '../open-meteo/open-meteo.client.js'

const DAY_MS = 86_400_000
export const SEARCH_POLICY: CachePolicy = { freshMs: 30 * DAY_MS, staleMs: 30 * DAY_MS }
/** Browsers and proxies keep a search a day at most, however long we cache it. */
const SEARCH_MAX_AGE_SECONDS = 86_400

const searchEntrySchema = z.array(placeSchema)

/** The query as it is cached and sent: one form for "  KRAKÓW " and "kraków". */
export function normalizeQuery(q: string): string {
  // Lower case before NFC: lowercasing can decompose (İ → i + dot above).
  return stripInvisible(q).trim().replace(/\s+/g, ' ').toLowerCase().normalize('NFC')
}

export interface SearchResult {
  body: PlaceSearchResponse
  cacheControl: string
}

@Injectable()
export class PlacesService {
  constructor(
    private readonly fetcher: CachedFetcher,
    private readonly client: OpenMeteoClient,
    private readonly quota: NewPlacesQuota,
    private readonly searchQuota: SearchQuota,
    private readonly metrics: MetricsService,
    private readonly geo: GeoPlacesStore
  ) {}

  /**
   * The place with GeoNames id `id`, named in `lang`, cached like a search. A
   * lookup new to the cache takes one fetch from the quota. An unknown id
   * throws PlaceNotFoundError and is not cached: the quota bounds the cost.
   */
  async lookup(id: number, lang: Language): Promise<{ body: Place; cacheControl: string }> {
    const ip = currentRequest()?.clientIp ?? 'unknown'
    const result = await this.metrics.track(
      'place',
      this.fetcher.get(
        `place:v1:${lang}:${id}`,
        placeSchema,
        SEARCH_POLICY,
        () => this.client.getPlace(id, lang),
        { beforeLoad: onceForRequest(() => this.quota.take(ip)), label: 'place' }
      )
    )
    return {
      body: result.value,
      cacheControl: cacheControl([result], new Date(), SEARCH_MAX_AGE_SECONDS)
    }
  }

  /**
   * The place nearest to the point (GeoNames, 5 km at most), named in `lang`
   * like a lookup by id. No place that near throws PlaceNotFoundError; the
   * table read failing (or the table missing) a StorageUnavailableError.
   */
  async nearest(
    lat: number,
    lon: number,
    lang: Language
  ): Promise<{ body: Place; cacheControl: string }> {
    const id = await this.geo.nearest(lat, lon)
    if (id === null) throw new PlaceNotFoundError('No place within 5 km')
    return this.lookup(id, lang)
  }

  /** Up to 10 places matching `q`, named in `lang`. A search new to the cache takes one fetch from the search quota. */
  async search(q: string, lang: Language): Promise<SearchResult> {
    const query = normalizeQuery(q)
    const ip = currentRequest()?.clientIp ?? 'unknown'
    const result = await this.metrics.track(
      'search',
      this.fetcher.get(
        `search:v1:${lang}:${query}`,
        searchEntrySchema,
        SEARCH_POLICY,
        () => this.client.searchPlaces(query, lang),
        { beforeLoad: onceForRequest(() => this.searchQuota.take(ip)), label: 'search' }
      )
    )
    return {
      body: { results: result.value },
      cacheControl: cacheControl([result], new Date(), SEARCH_MAX_AGE_SECONDS)
    }
  }
}
