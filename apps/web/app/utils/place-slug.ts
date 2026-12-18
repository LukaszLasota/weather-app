/** The largest GeoNames id the API accepts (a signed 32-bit integer). */
const MAX_PLACE_ID = 2_147_483_647

/** Letters NFD does not split into a base letter and a mark. */
const LATIN: Record<string, string> = {
  ł: 'l',
  đ: 'd',
  ð: 'd',
  ø: 'o',
  æ: 'ae',
  œ: 'oe',
  ß: 'ss',
  þ: 'th',
  ı: 'i'
}

/**
 * The address part of a place: `3094802-krakow`. The name only helps people
 * read the link: plain lower-case Latin letters and digits joined by hyphens,
 * or the id alone when nothing of the name is left (東京 gives `1850147`).
 */
export function placeSlug(place: { id: number; name: string }): string {
  const name = place.name
    .toLowerCase()
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .replace(/[łđðøæœßþı]/g, (c) => LATIN[c]!)
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return name ? `${place.id}-${name}` : String(place.id)
}

/** Rounded to 2 places (about 1 km): enough for a forecast, and less precise than the device. */
const round = (value: number) => Number(value.toFixed(2)) + 0

/** The address part of "my location": `@50.06,19.94`. */
export function coordsSlug(lat: number, lon: number): string {
  return `@${round(lat)},${round(lon)}`
}

export type ParsedPlaceSlug =
  { kind: 'id'; id: number } | { kind: 'coords'; lat: number; lon: number }

const ID_SLUG = /^([1-9]\d{0,9})(?:-.*)?$/
const NUMBER = '(-?\\d{1,3}(?:\\.\\d{1,4})?)'
const COORDS_SLUG = new RegExp(`^@${NUMBER},${NUMBER}$`)

/**
 * Reads a place address. Anything that is not a valid id (1 to 2^31 - 1) or
 * coordinates in range with 4 places at most gives null, so a bad link never
 * reaches the API.
 */
export function parsePlaceSlug(slug: string): ParsedPlaceSlug | null {
  const id = ID_SLUG.exec(slug)
  if (id) {
    const value = Number(id[1])
    return value <= MAX_PLACE_ID ? { kind: 'id', id: value } : null
  }
  const coords = COORDS_SLUG.exec(slug)
  if (!coords) return null
  const lat = Number(coords[1]) + 0
  const lon = Number(coords[2]) + 0
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return null
  return { kind: 'coords', lat, lon }
}
