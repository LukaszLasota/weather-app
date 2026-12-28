import type { PlaceNames, SavedPlace } from '@weatherhub/shared'

// Reads places kept in the browser, or sent by the API, without trusting them.

export type PlaceLanguage = 'pl' | 'en'

const LANGUAGES: readonly PlaceLanguage[] = ['pl', 'en']

export const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
export const isText = (value: unknown): value is string => typeof value === 'string' && value !== ''
const textOrNull = (value: unknown) => value === null || typeof value === 'string'
export const isId = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value > 0
export const inRange = (value: unknown, limit: number): value is number =>
  typeof value === 'number' && Number.isFinite(value) && Math.abs(value) <= limit

/** Only the known languages, and only real names, are kept. */
export function readNames(value: unknown): PlaceNames | null {
  if (!isObject(value)) return null
  const kept: PlaceNames = {}
  for (const lang of LANGUAGES) if (isText(value[lang])) kept[lang] = value[lang]
  return kept
}

/** A name in one language, or in the other while this one is not known. */
export const nameIn = (names: PlaceNames, language: PlaceLanguage): string =>
  names[language] ?? names.pl ?? names.en ?? ''

/** A place as it was stored, or null when it cannot be used. */
export function readPlace(value: unknown): SavedPlace | null {
  if (!isObject(value)) return null
  const kept = readNames(value.names)
  if (
    !isId(value.id) ||
    !kept ||
    Object.keys(kept).length === 0 ||
    !textOrNull(value.admin1) ||
    !textOrNull(value.country) ||
    !inRange(value.latitude, 90) ||
    !inRange(value.longitude, 180)
  ) {
    return null
  }
  return {
    id: value.id,
    names: kept,
    admin1: value.admin1 as string | null,
    country: value.country as string | null,
    latitude: value.latitude,
    longitude: value.longitude
  }
}
