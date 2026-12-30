import type { AirResponse, ForecastDay, ForecastResponse } from '@weatherhub/shared'
import { placeNow } from './local-time'
import { shownMm } from './units'
import { weatherKind } from './weather-code'

/** What the planner rates, in the order it shows them. */
export const ACTIVITIES = ['run', 'bike', 'walk', 'laundry', 'grill'] as const
export type Activity = (typeof ACTIVITIES)[number]

/** From the best to the worst. */
export const RATINGS = ['good', 'fair', 'poor'] as const
export type Rating = (typeof RATINGS)[number]

/** The hours of a day it rates: from this one on, up to the start of the last. */
export const FIRST_HOUR = 6
export const LAST_HOUR = 23
/** Until this hour the plan is about today, then about tomorrow. */
export const TOMORROW_FROM = 18

export type Condition =
  | 'apparentTemperature'
  | 'temperature'
  | 'precipitationProbability'
  | 'precipitation'
  | 'windGusts'
  | 'humidity'
  | 'smog'

export type Reason =
  | 'cool'
  | 'cold'
  | 'warm'
  | 'hot'
  | 'mayRain'
  | 'rain'
  | 'snow'
  | 'freezingRain'
  | 'storm'
  | 'wind'
  | 'strongWind'
  | 'humid'
  | 'tooHumid'
  | 'smog'
  | 'heavySmog'
  | 'dark'

/** Both ends belong to it; null: no end on that side. */
export type Range = readonly [from: number | null, to: number | null]
export interface Limit {
  good: Range
  /** Wider than `good`; beyond it the hour is poor. */
  fair: Range
}
export interface Rule {
  limits: Partial<Record<Condition, Limit>>
  /** After dark at most fair. */
  daylight?: boolean
  /** How many hours in a row it takes. */
  atLeast?: number
  /** What the table shows of each hour. */
  shown: readonly Condition[]
}

const upTo = (good: number, fair: number): Limit => ({ good: [null, good], fair: [null, fair] })
const from = (good: number, fair: number): Limit => ({ good: [good, null], fair: [fair, null] })
const SMOG = upTo(60, 80)

/** °C, %, mm in an hour, km/h, and the European air quality index. */
export const RULES: Record<Activity, Rule> = {
  run: {
    limits: {
      apparentTemperature: { good: [3, 18], fair: [-10, 26] },
      precipitationProbability: upTo(30, 60),
      precipitation: upTo(0.1, 1),
      windGusts: upTo(40, 60),
      smog: SMOG
    },
    daylight: true,
    shown: ['apparentTemperature', 'precipitationProbability', 'windGusts']
  },
  bike: {
    limits: {
      apparentTemperature: { good: [10, 27], fair: [2, 33] },
      precipitationProbability: upTo(20, 50),
      precipitation: upTo(0, 0.3),
      windGusts: upTo(35, 50),
      smog: SMOG
    },
    daylight: true,
    shown: ['apparentTemperature', 'precipitationProbability', 'windGusts']
  },
  walk: {
    limits: {
      apparentTemperature: { good: [8, 27], fair: [-5, 32] },
      precipitationProbability: upTo(30, 60),
      precipitation: upTo(0.1, 0.5),
      windGusts: upTo(45, 65),
      smog: SMOG
    },
    daylight: true,
    shown: ['apparentTemperature', 'precipitationProbability', 'windGusts']
  },
  laundry: {
    limits: {
      temperature: from(12, 5),
      humidity: upTo(65, 80),
      precipitationProbability: upTo(20, 40),
      precipitation: upTo(0, 0),
      windGusts: upTo(50, 65)
    },
    atLeast: 3,
    shown: ['temperature', 'precipitationProbability', 'humidity']
  },
  grill: {
    limits: {
      temperature: from(15, 8),
      precipitationProbability: upTo(20, 40),
      precipitation: upTo(0, 0),
      windGusts: upTo(30, 45)
    },
    shown: ['temperature', 'precipitationProbability', 'windGusts']
  }
}

/** One hour as the planner sees it: what the weather is at its start and during it. */
export type PlannerHour = Record<Condition, number | null> & {
  /** Its start, the place's local time: "2026-12-17T15:00". */
  time: string
  /** 15 for the hour from 15:00 to 16:00. */
  hour: number
  weatherCode: number | null
  dark: boolean
}

export interface PlannerDay {
  /** The place's local date. */
  date: string
  /** 0 is today, 1 tomorrow, 2 the day after. */
  ahead: number
  hours: PlannerHour[]
}

const HOUR_MS = 3_600_000
const hourOf = (time: string) => Number(time.slice(11, 13))
/** A local time as if it were UTC: for differences, and to find the hour in UTC. */
const asUtc = (local: string) => Date.parse(`${local}:00Z`)

/**
 * By the middle of the hour. In a polar day the source gives a sunset at the
 * next midnight, in a polar night one at the same moment as the sunrise.
 */
function isDark(time: string, day: ForecastDay | undefined): boolean {
  if (!day?.sunrise || !day.sunset) return false
  const middle = `${time.slice(0, 13)}:30`
  return middle < day.sunrise || middle >= day.sunset
}

/** The index of each hour of the air forecast by its start (ms); none in what was kept of an older answer. */
function smogByHour(air: AirResponse | null): Map<number, number | null> {
  const hours = (air as Partial<AirResponse> | null)?.hours
  if (!Array.isArray(hours)) return new Map()
  return new Map(hours.map(({ time, europeanAqi }) => [Date.parse(time), europeanAqi]))
}

/**
 * The hours of the forecast still to come, by day; no day without any. The
 * source gives the precipitation, its probability, the gusts and the kind of
 * precipitation (the weather code) for the hour before each time: those of
 * 15:00 to 16:00 are at 16:00, so the last time of all has no hour.
 */
export function plannerDays(
  { hourly, daily, location }: ForecastResponse,
  air: AirResponse | null,
  now: Date
): PlannerDay[] {
  const smog = smogByHour(air)
  const offsetMs = location.utcOffsetSeconds * 1_000
  const current = placeNow(location.utcOffsetSeconds, now)
  const today = Date.parse(current.slice(0, 10))
  const days: PlannerDay[] = []
  for (const forecast of hourly) {
    const { time } = forecast
    const hour = hourOf(time)
    if (time.slice(0, 13) < current.slice(0, 13)) continue
    if (hour < FIRST_HOUR || hour >= LAST_HOUR) continue
    const date = time.slice(0, 10)
    let day = days.at(-1)
    if (day?.date !== date) {
      day = { date, ahead: Math.round((Date.parse(date) - today) / (24 * HOUR_MS)), hours: [] }
      days.push(day)
    }
    // Where the hours begin at half past in UTC: the one that begins within this one.
    const utcHour = Math.ceil((asUtc(time) - offsetMs) / HOUR_MS) * HOUR_MS
    day.hours.push({
      time,
      hour,
      temperature: forecast.temperature,
      apparentTemperature: forecast.apparentTemperature ?? null,
      humidity: forecast.humidity ?? null,
      precipitationProbability: forecast.precipitationProbability,
      precipitation: forecast.precipitation,
      windGusts: forecast.windGusts ?? null,
      weatherCode: forecast.weatherCode,
      smog: smog.get(utcHour) ?? null,
      dark: isDark(
        time,
        daily.find((one) => one.date === date)
      )
    })
  }
  return days
}

/** Which day the plan is about before anyone picks one. */
export function dayToPlan(days: readonly PlannerDay[], placeTime: string): PlannerDay | null {
  const ahead = hourOf(placeTime) < TOMORROW_FROM ? 0 : 1
  return days.find((day) => day.ahead >= ahead) ?? days.at(-1) ?? null
}

/** What is wrong when a value is under or over its limit: a little, and too much. */
const TOO_LITTLE: Partial<Record<Condition, readonly [Reason, Reason]>> = {
  apparentTemperature: ['cool', 'cold'],
  temperature: ['cool', 'cold']
}
const TOO_MUCH: Record<Condition, readonly [Reason, Reason]> = {
  apparentTemperature: ['warm', 'hot'],
  temperature: ['warm', 'hot'],
  precipitationProbability: ['mayRain', 'rain'],
  precipitation: ['mayRain', 'rain'],
  windGusts: ['wind', 'strongWind'],
  humidity: ['humid', 'tooHumid'],
  smog: ['smog', 'heavySmog']
}

const FREEZING = [56, 57, 66, 67]
const RAINY = ['drizzle', 'rain', 'showers', 'thunderstorm']

/** Whether what may fall is snow: by the code, or by the frost when it says nothing of rain. */
function isSnowy({ weatherCode, temperature }: PlannerHour): boolean {
  const kind = weatherKind(weatherCode)
  return kind === 'snow' || (temperature !== null && temperature < 0 && !RAINY.includes(kind))
}

/** As the table shows it (in °C and km/h), so that a "40" is never over a limit of 40. */
const asShown = (condition: Condition, value: number) =>
  condition === 'precipitation' ? shownMm(value) : Math.sign(value) * Math.round(Math.abs(value))

const isWithin = (value: number, [low, high]: Range) =>
  (low === null || value >= low) && (high === null || value <= high)

export interface HourRating {
  rating: Rating
  /** Why it is no better; none when it is good. */
  reasons: Reason[]
}

/**
 * How good an hour is for the activity: as good as its worst condition. Null
 * when the forecast lacks something it goes by. Only the smog may be missing:
 * the weather alone decides then.
 */
export function rateHour(activity: Activity, hour: PlannerHour): HourRating | null {
  const { limits, daylight = false } = RULES[activity]
  const why: Record<'fair' | 'poor', Reason[]> = { fair: [], poor: [] }
  const add = (rating: 'fair' | 'poor', reason: Reason) => {
    if (!why[rating].includes(reason)) why[rating].push(reason)
  }
  if (weatherKind(hour.weatherCode) === 'thunderstorm') add('poor', 'storm')
  if (hour.weatherCode !== null && FREEZING.includes(hour.weatherCode)) add('poor', 'freezingRain')
  for (const [name, { good, fair }] of Object.entries(limits)) {
    const condition = name as Condition
    const exact = hour[condition]
    if (exact === null || !Number.isFinite(exact)) {
      if (condition === 'smog') continue
      return null
    }
    const value = asShown(condition, exact)
    if (isWithin(value, good)) continue
    const rating = isWithin(value, fair) ? 'fair' : 'poor'
    const tooLittle = good[0] !== null && value < good[0]
    const words = (tooLittle && TOO_LITTLE[condition]) || TOO_MUCH[condition]
    const reason = words[rating === 'fair' ? 0 : 1]
    if (reason !== 'rain') add(rating, reason)
    else if (!why.poor.includes('storm') && !why.poor.includes('freezingRain'))
      add(rating, isSnowy(hour) ? 'snow' : 'rain')
  }
  if (daylight && hour.dark) add('fair', 'dark')
  if (why.poor.length > 0) return { rating: 'poor', reasons: why.poor }
  if (why.fair.length > 0) return { rating: 'fair', reasons: why.fair }
  return { rating: 'good', reasons: [] }
}

/** Hours in a row: from the start of the first to the end of the last. */
export interface Span {
  from: number
  to: number
}

export interface PlanNote {
  /**
   * `why`: what keeps the best hours, or the whole day, from being good.
   * `poor`, `fair`: when else it is worse than at its best. `always`: every
   * hour is good. `short`: too few hours in a row.
   */
  kind: 'why' | 'poor' | 'fair' | 'always' | 'short'
  span?: Span
  reasons: Reason[]
}

export interface ActivityPlan {
  activity: Activity
  /** For each hour of the day. */
  hours: (HourRating | null)[]
  /** The hours to pick; null: none that day. */
  best: (Span & { rating: 'good' | 'fair' }) | null
  /** The one thing to say about the day. */
  note: PlanNote | null
  /** Whether the forecast had enough to rate any hour. */
  rated: boolean
}

interface Run extends Span {
  reasons: Reason[]
}

/** Each run of hours that pass, with why they are no better, the most frequent reason first. */
function runsOf(
  hours: readonly PlannerHour[],
  ratings: readonly (HourRating | null)[],
  passes: (rating: Rating) => boolean
): Run[] {
  const runs: { from: number; to: number; ratings: HourRating[] }[] = []
  ratings.forEach((rated, i) => {
    if (!rated || !passes(rated.rating)) return
    const { hour } = hours[i]!
    const last = runs.at(-1)
    if (last?.to === hour) {
      last.to = hour + 1
      last.ratings.push(rated)
    } else runs.push({ from: hour, to: hour + 1, ratings: [rated] })
  })
  return runs.map((run) => ({ from: run.from, to: run.to, reasons: reasonsOf(run.ratings) }))
}

function reasonsOf(ratings: readonly HourRating[]): Reason[] {
  const counts = new Map<Reason, number>()
  for (const { reasons } of ratings)
    for (const reason of reasons) counts.set(reason, (counts.get(reason) ?? 0) + 1)
  return [...counts].sort(([, a], [, b]) => b - a).map(([reason]) => reason)
}

/** The longest; of equal ones the first. */
const longest = (runs: readonly Run[]): Run | null =>
  runs.reduce<Run | null>(
    (best, run) => (!best || run.to - run.from > best.to - best.from ? run : best),
    null
  )

/** The best hours of a day for an activity. */
export function planActivity(activity: Activity, { hours }: PlannerDay): ActivityPlan {
  const { atLeast = 1 } = RULES[activity]
  const ratings = hours.map((hour) => rateHour(activity, hour))
  const runs = (passes: (rating: Rating) => boolean) => runsOf(hours, ratings, passes)
  const enough = (run: Run) => run.to - run.from >= atLeast
  const good = longest(runs((rating) => rating === 'good').filter(enough))
  // Good hours too few in a row count with the fair ones next to them.
  const open = runs((rating) => rating !== 'poor')
  const fair = good ? null : longest(open.filter(enough))
  const picked = good ?? fair
  return {
    activity,
    hours: ratings,
    best: picked && { from: picked.from, to: picked.to, rating: good ? 'good' : 'fair' },
    note: note(),
    rated: ratings.some((one) => one !== null)
  }

  function note(): PlanNote | null {
    if (fair) return { kind: 'why', reasons: fair.reasons }
    const poor = longest(runs((rating) => rating === 'poor'))
    if (!good) {
      if (open.length > 0) return { kind: 'short', reasons: [] }
      const all = ratings.filter((one) => one !== null)
      return all.length > 0 ? { kind: 'why', reasons: reasonsOf(all) } : null
    }
    const worse = poor ?? longest(runs((rating) => rating === 'fair'))
    if (worse)
      return {
        kind: poor ? 'poor' : 'fair',
        span: { from: worse.from, to: worse.to },
        reasons: worse.reasons
      }
    return ratings.includes(null) ? null : { kind: 'always', reasons: [] }
  }
}

export const planDay = (day: PlannerDay): ActivityPlan[] =>
  ACTIVITIES.map((activity) => planActivity(activity, day))

/**
 * When a day has good hours for nothing: what spoils it, and the day that has
 * them for the most. Null when the day is not so bad, or no other is better.
 */
export function betterDay(
  days: readonly PlannerDay[],
  day: PlannerDay
): { reasons: Reason[]; day: PlannerDay } | null {
  const goodFor = (one: PlannerDay) =>
    planDay(one).filter(({ best }) => best?.rating === 'good').length
  if (goodFor(day) > 0) return null
  const [best] = days
    .map((one) => ({ day: one, count: goodFor(one) }))
    .filter(({ count }) => count > 0)
    .sort((a, b) => b.count - a.count)
  if (!best) return null
  const hours = planDay(day).flatMap((plan) => plan.hours.filter((one) => one !== null))
  // "Dark" is every evening's: it does not make a day worse than another.
  const reasons = reasonsOf(hours).filter((reason) => reason !== 'dark')
  return reasons.length > 0 ? { reasons: reasons.slice(0, 3), day: best.day } : null
}

/** For how many of the hours the smog is known. */
export function smogKnown({ hours }: PlannerDay): 'all' | 'some' | 'none' {
  const known = hours.filter(({ smog }) => smog !== null).length
  if (known === hours.length) return 'all'
  return known > 0 ? 'some' : 'none'
}
