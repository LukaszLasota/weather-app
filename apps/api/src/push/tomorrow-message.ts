import {
  type AccountSettings,
  type ForecastDay,
  type Language,
  type PushMessage,
  type SavedPlace,
  WEATHER_KINDS,
  WEATHER_LIMITS,
  type WeatherKind
} from '@weatherhub/shared'
import { inOneList, message, placeName } from './push-messages.js'

export interface PlaceTomorrow {
  place: SavedPlace
  day: ForecastDay
}

/** The units the person sees on the pages. */
export type PushUnits = Pick<AccountSettings, 'temperatureUnit' | 'windUnit'>
const METRIC: PushUnits = { temperatureUnit: 'c', windUnit: 'kmh' }

/** The value a kind is about, as the source gives it; null: not known. */
const VALUE: Record<WeatherKind, (day: ForecastDay) => number | null> = {
  frost: ({ temperatureMin }) => temperatureMin,
  heat: ({ temperatureMax }) => temperatureMax,
  wind: ({ windGustsMax }) => windGustsMax,
  rain: ({ precipitationSum }) => precipitationSum
}

const WIND = {
  kmh: { of: 1, name: 'km/h', decimals: 0 },
  ms: { of: 3.6, name: 'm/s', decimals: 1 },
  mph: { of: 1.609344, name: 'mph', decimals: 0 }
} as const

/** A half counts away from zero, as on the pages: `Math.round(-0.5)` is 0. */
const rounded = (value: number, decimals = 0) =>
  (Math.sign(value) * Math.round(Math.abs(value) * 10 ** decimals)) / 10 ** decimals

/** A value of the source as the person reads it, in their units. */
function read(kind: WeatherKind, value: number, { temperatureUnit, windUnit }: PushUnits): number {
  if (kind === 'rain') return rounded(value)
  if (kind === 'wind') return rounded(value / WIND[windUnit].of, WIND[windUnit].decimals)
  return rounded(temperatureUnit === 'f' ? (value * 9) / 5 + 32 : value)
}

/** Whether tomorrow passes the limit of a kind, both as the person reads them. */
function passes(kind: WeatherKind, day: ForecastDay, units: PushUnits): boolean {
  const value = VALUE[kind](day)
  if (value === null) return false
  const [here, limit] = [read(kind, value, units), read(kind, WEATHER_LIMITS[kind], units)]
  return kind === 'frost' ? here < limit : here >= limit
}

const NAMES = {
  pl: {
    frost: 'mróz',
    heat: 'upał',
    wind: 'silny wiatr',
    rain: 'ulewa',
    snow: 'intensywny śnieg'
  },
  en: { frost: 'frost', heat: 'heat', wind: 'strong wind', rain: 'heavy rain', snow: 'heavy snow' }
} as const satisfies Record<Language, Record<WeatherKind | 'snow', string>>

const TEXTS = {
  pl: {
    title: (kinds: string) => `Jutro: ${kinds}`,
    frost: (value: string) => `najniżej ${value}`,
    heat: (value: string) => `do ${value}`,
    wind: (value: string) => `porywy do ${value}`,
    rain: (value: string) => `opad ${value}`,
    // The same form for every number from 2 on.
    more: (count: number) => `Także w ${count} innych miejscach.`
  },
  en: {
    title: (kinds: string) => `Tomorrow: ${kinds}`,
    frost: (value: string) => `down to ${value}`,
    heat: (value: string) => `up to ${value}`,
    wind: (value: string) => `gusts up to ${value}`,
    rain: (value: string) => `${value} of precipitation`,
    more: (count: number) => `Also in ${count} other places.`
  }
} as const

/** The day's code of WMO is that of its worst weather. */
const SNOW_CODES = [71, 73, 75, 77, 85, 86]
const nameOf = (kind: WeatherKind, { weatherCode }: ForecastDay) =>
  kind === 'rain' && SNOW_CODES.includes(weatherCode ?? -1) ? 'snow' : kind

/** How many places are told of before the rest is only counted. */
const MOST_PLACES = 4

/**
 * Tomorrow at someone's places, as far as it passes the limits of what they
 * asked for; null when it does nowhere. A tap opens the page of the place, or
 * the list of them.
 */
export function tomorrowMessage(
  lang: Language,
  origin: string,
  kinds: readonly WeatherKind[],
  places: readonly PlaceTomorrow[],
  units: PushUnits = METRIC
): PushMessage | null {
  const hit = places.flatMap(({ place, day }) => {
    const here = WEATHER_KINDS.filter((kind) => kinds.includes(kind) && passes(kind, day, units))
    return here.length > 0 ? [{ place, day, here }] : []
  })
  const [first, ...others] = hit
  if (!first) return null

  const texts = TEXTS[lang]
  const found = new Set(hit.flatMap(({ day, here }) => here.map((kind) => nameOf(kind, day))))
  const names = ([...WEATHER_KINDS, 'snow'] as const).filter((name) => found.has(name))
  const title = texts.title(
    inOneList(
      lang,
      names.map((name) => NAMES[lang][name])
    )
  )
  const told = hit.length > MOST_PLACES ? hit.slice(0, MOST_PLACES - 1) : hit
  const lines = told.map(({ place, day, here }) => {
    const facts = here.map((kind) => texts[kind](measured(lang, kind, VALUE[kind](day)!, units)))
    return `${placeName(lang, place)}: ${facts.join(', ')}.`
  })
  if (told.length < hit.length) lines.push(texts.more(hit.length - told.length))
  const page = others.length === 0 ? `place/${first.place.id}` : ''
  return message(lang, `${origin}/${lang}/${page}`, { title, body: lines.join(' ') })
}

const NBSP = '\u00a0'

/** As the pages write it. */
function measured(lang: Language, kind: WeatherKind, value: number, units: PushUnits): string {
  const here = read(kind, value, units)
  if (kind === 'rain') return `${here}${NBSP}mm`
  if (kind === 'wind')
    return `${new Intl.NumberFormat(lang).format(here)}${NBSP}${WIND[units.windUnit].name}`
  return `${here < 0 ? '−' : ''}${Math.abs(here)}${NBSP}°${units.temperatureUnit.toUpperCase()}`
}
