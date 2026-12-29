import {
  type MeteoWarning,
  type SavedPlace,
  type WarningLevel,
  warningEvent,
  warningLevelSchema
} from '@weatherhub/shared'
import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import { warsawHour } from '../source-data/warsaw-time.js'

/** What a device has been told of, one entry for each message; kept until the warning ends. */
const toldSchema = z.object({
  id: z.string(),
  /** Our name of the event, or IMGW's when we have none. */
  event: z.string(),
  level: warningLevelSchema,
  from: z.string(),
  to: z.string(),
  /** Of the places the message was for. */
  counties: z.array(z.string()),
  at: z.string(),
  /** Whether the push service has taken it. */
  sent: z.boolean()
})
export type ToldWarning = z.infer<typeof toldSchema>
/** From the database. What cannot be read counts as nothing told: better twice than never. */
export const toldWarningsSchema = z.array(toldSchema).catch([])

export interface PlaceInCounty {
  place: SavedPlace
  /** Its TERYT code. */
  county: string
}

/** A message to send. */
export interface WarningNews {
  id: string
  warning: MeteoWarning
  places: SavedPlace[]
}

/**
 * How long a message may be on its way. After that it is sent again: the push
 * service refused it, or the process that was sending it has stopped. Less
 * than the time between two checks.
 */
const ON_ITS_WAY_MS = 4 * 60_000

/** The night, in Poland: only the most serious warnings are sent. */
const QUIET = { from: 22, to: 7 } as const
export const QUIET_LEVEL: WarningLevel = 3
export function isQuiet(now: Date): boolean {
  const hour = warsawHour(now.getTime())
  return hour >= QUIET.from || hour < QUIET.to
}

/**
 * What a device should be told now, and what it will have been told then.
 *
 * IMGW may issue a warning anew with another id, so a warning is known by its
 * event, place and time: while one told of lasts, another for the same event
 * in the same county at the same time is news only when its level is higher.
 */
export function warningNews(
  warnings: readonly MeteoWarning[],
  places: readonly PlaceInCounty[],
  before: readonly ToldWarning[],
  now: Date
): { news: WarningNews[]; told: ToldWarning[] } {
  const told = before.filter(
    ({ to, at, sent }) =>
      Date.parse(to) > now.getTime() && (sent || Date.parse(at) > now.getTime() - ON_ITS_WAY_MS)
  )
  const news: WarningNews[] = []
  const current = warnings
    .filter(({ to }) => Date.parse(to) > now.getTime())
    .toSorted((a, b) => b.level - a.level || Date.parse(a.from) - Date.parse(b.from))
  for (const warning of current) {
    const { level, from, to } = warning
    const event = warningEvent(warning.event) ?? warning.event
    const covered = new Set(
      told
        .filter((one) => one.event === event && one.level >= level && meet(one, warning))
        .flatMap(({ counties }) => counties)
    )
    const due = places.filter(
      ({ county }) => warning.counties.includes(county) && !covered.has(county)
    )
    if (due.length === 0) continue
    const id = randomUUID()
    const counties = [...new Set(due.map(({ county }) => county))]
    told.push({ id, event, level, from, to, counties, at: now.toISOString(), sent: false })
    news.push({ id, warning, places: due.map(({ place }) => place) })
  }
  // The most serious last: a phone shows the newest on top.
  return { news: news.toReversed(), told }
}

type Span = Pick<MeteoWarning, 'from' | 'to'>
/** The same one always does, also when by mistake it ends before it begins. */
const meet = (a: Span, b: Span) =>
  (a.from === b.from && a.to === b.to) ||
  (Date.parse(a.from) < Date.parse(b.to) && Date.parse(b.from) < Date.parse(a.to))
