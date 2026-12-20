import { createInterface } from 'node:readline'
import type { Readable } from 'node:stream'

// Rows of a GeoNames dump ("geoname" table, tab-separated, UTF-8):
// https://download.geonames.org/export/dump/readme.txt

/** One populated place for the `geo_places` table. */
export interface GeoPlaceRow {
  id: number
  /** Set for a place in a Polish city with powiat rights: the city's key (admin1.admin2). */
  cityKey: string | null
  population: number
  name: string
  countryCode: string
  latitude: number
  longitude: number
}

/**
 * Feature codes of class P (populated places) left out: abandoned,
 * historical, destroyed, a former capital, and parts of a town (PPLX): in a
 * city centre the town's own name is wanted, not its district's.
 */
const EXCLUDED_CODES = new Set(['PPLQ', 'PPLH', 'PPLW', 'PPLCH', 'PPLX'])

/** The name column is varchar(200); GeoNames allows 200 characters too. */
const MAX_NAME = 200

/** A populated place from a dump line, or null for any other line. */
export function parseGeoNamesLine(line: string): GeoPlaceRow | null {
  const f = line.split('\t')
  if (f.length < 9 || f[6] !== 'P' || EXCLUDED_CODES.has(f[7]!)) return null
  const id = Number(f[0])
  const latitude = Number(f[4])
  const longitude = Number(f[5])
  const name = f[1]!.trim()
  const countryCode = f[8]!.trim().toUpperCase()
  if (!Number.isInteger(id) || id <= 0 || id > 0xffffffff) return null
  // Number('') is 0: an empty column must not become a point at 0°.
  if (!f[4]!.trim() || !f[5]!.trim()) return null
  if (!(Math.abs(latitude) <= 90) || !(Math.abs(longitude) <= 180)) return null
  if (!name || name.length > MAX_NAME || !/^[A-Z]{2}$/.test(countryCode)) return null
  return {
    id,
    cityKey: cityKey(countryCode, f[10] ?? '', f[11] ?? ''),
    population: Number(f[14]) > 0 ? Math.min(Math.trunc(Number(f[14])), 0xffffffff) : 0,
    name,
    countryCode,
    // The columns hold 5 decimal places, as GeoNames gives them.
    latitude: Math.round(latitude * 1e5) / 1e5,
    longitude: Math.round(longitude * 1e5) / 1e5
  }
}

/**
 * A city with powiat rights (miasto na prawach powiatu) is a powiat of its
 * own: TERYT powiat codes 61 and up (Kraków 1261, Warszawa 1465). GeoNames
 * lists its districts and former villages as places of their own, so a point
 * in the centre of Kraków is nearest to "Stare Miasto"; the city's key lets
 * the import name all of them after the city.
 */
function cityKey(countryCode: string, admin1: string, admin2: string): string | null {
  if (countryCode !== 'PL' || !/^\d{2}(6[1-9]|[7-9]\d)$/.test(admin2)) return null
  return `${admin1}.${admin2}`
}

/** The populated places of a dump stream, line by line. */
export async function* readGeoNames(input: Readable): AsyncGenerator<GeoPlaceRow> {
  const lines = createInterface({ input, crlfDelay: Infinity })
  for await (const line of lines) {
    const row = parseGeoNamesLine(line)
    if (row) yield row
  }
}
