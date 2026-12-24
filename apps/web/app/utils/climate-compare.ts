import {
  CHANGE_RECENT_YEARS,
  type ClimateYear,
  type Language,
  MAP_CITIES,
  type MapCity
} from '@weatherhub/shared'
import { type ReadyArchive, differenceOf } from './climate-archive'

/** The two cities of the page, by GeoNames id. */
export interface CityPair {
  a: number
  b: number
}

const cityId = (query: unknown): number | null =>
  MAP_CITIES.find(({ id }) => String(id) === query)?.id ?? null

/** The cities of an address (?a=…&b=…): the largest ones instead of missing, unknown or equal ones. */
export function parsePair(a: unknown, b: unknown): CityPair {
  const first = cityId(a)
  const second = cityId(b)
  const other = (taken: number | null) => MAP_CITIES.find(({ id }) => id !== taken)!.id
  const chosen = first ?? other(second)
  return { a: chosen, b: second !== null && second !== chosen ? second : other(chosen) }
}

export const cityOf = (id: number): MapCity => MAP_CITIES.find((city) => city.id === id)!

/** The cities by name, as a person looks for one. */
export const citiesByName = (language: Language, tag: string): MapCity[] =>
  [...MAP_CITIES].sort((a, b) => a.name[language].localeCompare(b.name[language], tag))

const average = (values: number[]) => values.reduce((a, b) => a + b, 0) / values.length

/**
 * Two archives over the years both have: in January one can have a year more
 * than the other. `recent` are the last ten of them.
 */
export function compareArchives(a: ReadyArchive, b: ReadyArchive) {
  const to = Math.min(a.period.to, b.period.to)
  const from = to - CHANGE_RECENT_YEARS + 1
  const side = ({ years: all, trend, records }: ReadyArchive) => {
    const years = all.filter(({ year }) => year <= to)
    const last = years.filter(({ year }) => year >= from)
    const of = (value: (year: ClimateYear) => number) => average(last.map(value))
    const mean = of((year) => year.mean)
    return {
      years,
      trend,
      records,
      mean,
      precipitation: of((year) => year.precipitation),
      change: differenceOf(mean, trend.reference.mean).value
    }
  }
  return {
    period: { from: a.period.from, to },
    recent: { from, to },
    reference: { from: a.trend.reference.from, to: a.trend.reference.to },
    a: side(a),
    b: side(b)
  }
}
export type ArchiveComparison = ReturnType<typeof compareArchives>
