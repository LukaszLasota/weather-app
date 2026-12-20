// Distances on the Earth's surface, for the place nearest to a point.

/** Mean Earth radius (IUGG), in km. */
const EARTH_RADIUS_KM = 6371.0088
const KM_PER_DEGREE = (EARTH_RADIUS_KM * Math.PI) / 180
const RAD = Math.PI / 180

/** Great-circle distance between two points in degrees, in km (haversine). */
export function distanceKm(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const dLat = (lat2 - lat1) * RAD
  const dLon = (lon2 - lon1) * RAD
  const a =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin(dLon / 2) ** 2
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(a)))
}

/** A latitude band and one or two longitude ranges (two across the 180° meridian). */
export interface SearchBox {
  latMin: number
  latMax: number
  lonRanges: [number, number][]
}

/**
 * A box holding every point within `km` of the point: the rows to read
 * before measuring the real distance. Near a pole it spans every longitude.
 */
export function searchBox(lat: number, lon: number, km: number): SearchBox {
  const dLat = km / KM_PER_DEGREE
  const latMin = Math.max(-90, lat - dLat)
  const latMax = Math.min(90, lat + dLat)
  // The widest degree of longitude in the band is at its edge nearest a pole.
  const edge = Math.min(90, Math.abs(lat) + dLat)
  const cos = Math.cos(edge * RAD)
  const dLon = cos > 1e-9 ? dLat / cos : Infinity
  if (dLon >= 180) return { latMin, latMax, lonRanges: [[-180, 180]] }
  const lonMin = lon - dLon
  const lonMax = lon + dLon
  if (lonMin < -180)
    return {
      latMin,
      latMax,
      lonRanges: [
        [lonMin + 360, 180],
        [-180, lonMax]
      ]
    }
  if (lonMax > 180)
    return {
      latMin,
      latMax,
      lonRanges: [
        [lonMin, 180],
        [-180, lonMax - 360]
      ]
    }
  return { latMin, latMax, lonRanges: [[lonMin, lonMax]] }
}

/** The candidate nearest to the point, if it lies within `km`. */
export function nearestWithin<T extends { latitude: number; longitude: number }>(
  candidates: readonly T[],
  lat: number,
  lon: number,
  km: number
): T | null {
  let best: T | null = null
  let bestKm = km
  for (const candidate of candidates) {
    const d = distanceKm(lat, lon, candidate.latitude, candidate.longitude)
    if (d <= bestKm) {
      best = candidate
      bestKm = d
    }
  }
  return best
}
