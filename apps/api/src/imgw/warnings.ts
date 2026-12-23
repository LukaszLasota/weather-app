import {
  type HydroWarning,
  type MeteoWarning,
  VOIVODESHIPS,
  type VoivodeshipCode,
  type WarningLevel,
  countyCodeSchema,
  voivodeshipByName
} from '@weatherhub/shared'
import { z } from 'zod'
import { type ParsedList, parseList } from '../source-data/parse-list.js'
import { warsawToUtc } from '../source-data/warsaw-time.js'

// The warnings of https://danepubliczne.imgw.pl/api/data/{warningsmeteo,warningshydro},
// every value a string. Their times are Polish local times.

const text = z.string().trim().min(1)
/** A Polish local time as an ISO time in UTC. */
const time = z
  .string()
  .transform((value) => warsawToUtc(value)?.toISOString())
  // Also what the API promises: a year of more than four digits is no time for it.
  .pipe(z.iso.datetime())
const level = z.enum(['1', '2', '3']).transform((value) => Number(value) as WarningLevel)
/** Not worth losing a warning for: anything but a percentage, or no field, is null. */
const probability = z
  .unknown()
  .optional()
  .transform((value) => {
    const percent = typeof value === 'string' && value.trim() ? Number(value) : NaN
    return Number.isInteger(percent) && percent >= 0 && percent <= 100 ? percent : null
  })
/** "Brak." ("none") is no comment. */
const comment = z
  .unknown()
  .optional()
  .transform((value) =>
    typeof value === 'string' && !/^(brak\.?)?$/i.test(value.trim()) ? value.trim() : null
  )

const meteoSchema = z
  .object({
    id: text,
    nazwa_zdarzenia: text,
    stopien: level,
    prawdopodobienstwo: probability,
    obowiazuje_od: time,
    obowiazuje_do: time,
    opublikowano: time,
    tresc: text,
    komentarz: comment,
    teryt: z.array(countyCodeSchema).min(1)
  })
  .transform((raw): MeteoWarning => ({
    id: raw.id,
    event: raw.nazwa_zdarzenia,
    level: raw.stopien,
    probability: raw.prawdopodobienstwo,
    from: raw.obowiazuje_od,
    to: raw.obowiazuje_do,
    publishedAt: raw.opublikowano,
    text: raw.tresc,
    comment: raw.komentarz,
    counties: raw.teryt
  }))

const hydroSchema = z
  .object({
    numer: text,
    biuro: text,
    zdarzenie: text,
    // -1 is a drought.
    stopień: z.union([level, z.literal('-1').transform(() => null)]),
    prawdopodobienstwo: probability,
    data_od: time,
    // 9999-12-31 is "until further notice".
    data_do: time.transform((end) => (end.startsWith('9999-') ? null : end)),
    opublikowano: time,
    przebieg: text,
    komentarz: comment,
    obszary: z
      .array(
        z
          .object({ wojewodztwo: z.string().nullish(), opis: text })
          .transform(({ wojewodztwo, opis }) => ({
            voivodeship: voivodeshipByName(wojewodztwo ?? ''),
            description: opis
          }))
      )
      .min(1)
  })
  .transform((raw): HydroWarning => ({
    // Each office counts its own warnings: "Biuro … w Krakowie", number 28.
    id: `${raw.biuro.split(/\s+/).at(-1)}-${raw.numer}-${raw.opublikowano}`,
    event: raw.zdarzenie,
    level: raw.stopień,
    probability: raw.prawdopodobienstwo,
    from: raw.data_od,
    to: raw.data_do,
    publishedAt: raw.opublikowano,
    text: raw.przebieg,
    comment: raw.komentarz,
    areas: raw.obszary.map(({ voivodeship, description }) => ({
      voivodeship,
      description: areaName(description, voivodeship, raw.zdarzenie)
    }))
  }))

/** "małopolskie, zlewnia Soły, susza hydrologiczna" without what the warning says elsewhere. */
function areaName(text: string, voivodeship: VoivodeshipCode | null, event: string): string {
  const parts = text.split(', ')
  const same = (part: string | undefined, other: string) =>
    part?.trim().toLocaleLowerCase('pl') === other.toLocaleLowerCase('pl')
  if (parts.length > 1 && voivodeship && same(parts[0], VOIVODESHIPS[voivodeship].pl)) parts.shift()
  if (parts.length > 1 && same(parts.at(-1), event)) parts.pop()
  return parts.join(', ')
}

/** The weather warnings of an answer; null when the answer is not a list. */
export function parseMeteoWarnings(raw: unknown): ParsedList<MeteoWarning> | null {
  return parseWarnings(raw, meteoSchema)
}

/** The river warnings of an answer; null when the answer is not a list. */
export function parseHydroWarnings(raw: unknown): ParsedList<HydroWarning> | null {
  return parseWarnings(raw, hydroSchema, ({ areas }) =>
    // No place gets a warning for an area we cannot put on the map.
    areas.some(({ voivodeship }) => voivodeship === null) ? 'obszary' : null
  )
}

/** Without warnings IMGW sends `{"message": "Brak ostrzeżeń meteorologicznych"}` instead of a list. */
function parseWarnings<T extends { id: string }>(
  raw: unknown,
  schema: z.ZodType<T>,
  missingIn?: (entry: T) => string | null
): ParsedList<T> | null {
  if (Array.isArray(raw)) return parseList(raw, schema, missingIn)
  const none = z.object({ message: z.string().regex(/^brak ostrze/i) }).safeParse(raw)
  return none.success ? { entries: [], skipped: 0, partial: 0, wrongFields: [] } : null
}
