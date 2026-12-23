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
import { warsawToUtc } from './warsaw-time.js'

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
    data_do: z.union([
      z
        .string()
        .startsWith('9999-')
        .transform(() => null),
      time
    ]),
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

export interface ParsedWarnings<T> {
  warnings: T[]
  /** Entries left out, as their shape was not the one we know. */
  skipped: number
  /** The fields that were wrong in them, for the log. */
  wrongFields: string[]
}

/** The weather warnings of an answer; null when the answer is not a list of them. */
export function parseMeteoWarnings(raw: unknown): ParsedWarnings<MeteoWarning> | null {
  return parseList(raw, meteoSchema)
}

/** The river warnings of an answer; null when the answer is not a list of them. */
export function parseHydroWarnings(raw: unknown): ParsedWarnings<HydroWarning> | null {
  return parseList(raw, hydroSchema)
}

/**
 * One entry we cannot read must not hide the others, but a list without a
 * readable one must not pass for "no warnings". Without warnings IMGW sends
 * `{"message": "Brak ostrzeżeń meteorologicznych"}` instead of a list.
 */
function parseList<T extends { id: string }>(
  raw: unknown,
  schema: z.ZodType<T>
): ParsedWarnings<T> | null {
  if (!Array.isArray(raw)) {
    const none = z.object({ message: z.string().regex(/^brak ostrze/i) }).safeParse(raw)
    return none.success ? { warnings: [], skipped: 0, wrongFields: [] } : null
  }
  const parsed: T[] = []
  const wrongFields = new Set<string>()
  for (const entry of raw) {
    const { success, data, error } = schema.safeParse(entry)
    if (success) parsed.push(data)
    else for (const { path } of error.issues) wrongFields.add(String(path[0] ?? 'entry'))
  }
  if (raw.length > 0 && parsed.length === 0) return null
  return {
    // The same warning twice would be shown twice.
    warnings: [...new Map(parsed.map((warning) => [warning.id, warning])).values()],
    skipped: raw.length - parsed.length,
    wrongFields: [...wrongFields]
  }
}
