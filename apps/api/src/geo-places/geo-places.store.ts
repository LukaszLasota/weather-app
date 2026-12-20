import { and, between, or } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { geoPlaces } from '../db/schema.js'
import { STORAGE_TIMEOUT_MS, withStorageTimeout } from '../db/storage-timeout.js'
import { nearestWithin, searchBox } from './geometry.js'

/** How far the nearest place may be, in km; farther means no place. */
export const NEAREST_MAX_KM = 5

/** The `geo_places` table: the GeoNames place nearest to a point. */
export class GeoPlacesStore {
  constructor(
    private readonly db: MySql2Database,
    private readonly timeoutMs = STORAGE_TIMEOUT_MS
  ) {}

  /**
   * The GeoNames id of the place nearest to the point within `maxKm` (for
   * a part of a Polish city, the city's; see the import), or null. Reads the rows in a box around the point (the index on latitude
   * and longitude), then measures the real distance. A failure, a missing
   * table included, is a StorageUnavailableError.
   */
  async nearest(lat: number, lon: number, maxKm = NEAREST_MAX_KM): Promise<number | null> {
    const box = searchBox(lat, lon, maxKm)
    const rows = await withStorageTimeout(
      () =>
        this.db
          .select({
            id: geoPlaces.shownId,
            latitude: geoPlaces.latitude,
            longitude: geoPlaces.longitude
          })
          .from(geoPlaces)
          .where(
            and(
              between(geoPlaces.latitude, box.latMin, box.latMax),
              or(...box.lonRanges.map(([min, max]) => between(geoPlaces.longitude, min, max)))
            )
          ),
      this.timeoutMs
    )
    return nearestWithin(rows, lat, lon, maxKm)?.id ?? null
  }
}
