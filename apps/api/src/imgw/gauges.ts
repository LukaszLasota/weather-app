import { z } from 'zod'
import { type ParsedList, parseList } from './parse-list.js'

// The river gauges of https://danepubliczne.imgw.pl/api/data/hydro, every
// value a string or null. Unlike in the warnings, the times are in UTC.

/** A gauge with both levels, and what it last showed. */
export interface MeasuredGauge {
  id: string
  name: string
  river: string
  latitude: number
  longitude: number
  /** In cm, like every level. */
  warningLevel: number
  alarmLevel: number
  measured: { level: number; at: Date } | null
}

const text = z.string().trim().min(1)
const number = text.transform(Number).pipe(z.number())
const cm = number.transform(Math.round)
/** "2026-12-23 13:50:00" */
const utc = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/)
  .transform((value) => new Date(`${value.replace(' ', 'T')}Z`))
  .pipe(z.date())

/** A gauge can be silent; a measurement we cannot read is none. */
const measured = z
  .object({ stan_wody: cm, stan_wody_data_pomiaru: utc })
  .transform((raw) => ({ level: raw.stan_wody, at: raw.stan_wody_data_pomiaru }))

const gaugeSchema = z
  .looseObject({
    id_stacji: text.max(12),
    stacja: text,
    rzeka: text,
    lat: number.pipe(z.number().min(-90).max(90)),
    lon: number.pipe(z.number().min(-180).max(180)),
    stan_ostrzegawczy: cm,
    stan_alarmowy: cm
  })
  .refine((raw) => raw.stan_ostrzegawczy < raw.stan_alarmowy, { path: ['stan_alarmowy'] })
  .transform((raw): MeasuredGauge => ({
    id: raw.id_stacji,
    name: raw.stacja,
    river: raw.rzeka,
    latitude: raw.lat,
    longitude: raw.lon,
    warningLevel: raw.stan_ostrzegawczy,
    alarmLevel: raw.stan_alarmowy,
    measured: measured.safeParse(raw).data ?? null
  }))

/** A third of the gauges have no levels to compare with: nothing is wrong with them. */
const hasLevels = z.object({ stan_ostrzegawczy: z.string(), stan_alarmowy: z.string() })

/** The gauges with both levels; null when the answer is not a list. */
export function parseGauges(raw: unknown): ParsedList<MeasuredGauge> | null {
  if (!Array.isArray(raw)) return null
  return parseList(
    raw.filter((entry) => hasLevels.safeParse(entry).success),
    gaugeSchema
  )
}
