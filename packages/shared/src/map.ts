import { z } from 'zod'
import { FORECAST_HOURS, forecastHourSchema } from './forecast.js'
import { type Language, languageSchema } from './places.js'

export interface MapCity {
  /** GeoNames id, as in GET /api/places/:id. */
  id: number
  name: Record<Language, string>
  latitude: number
  longitude: number
}

/**
 * The cities the map shows: the 18 voivodeship capitals (two voivodeships
 * have two, one for the governor and one for the assembly) and three towns of
 * the author's choice, the most populous first. Ids, coordinates and names are
 * those of GET /api/places/:id.
 */
export const MAP_CITIES: readonly MapCity[] = [
  city(756135, 'Warszawa', 'Warsaw', 52.22977, 21.01178),
  city(3094802, 'Kraków', 'Krakow', 50.06143, 19.93658),
  city(3081368, 'Wrocław', 'Wroclaw', 51.10286, 17.03006),
  city(3093133, 'Łódź', 'Lodz', 51.77058, 19.47395),
  city(3088171, 'Poznań', 'Poznan', 52.40692, 16.92993),
  city(3099434, 'Gdańsk', 'Gdansk', 54.35227, 18.64912),
  city(3083829, 'Szczecin', 'Szczecin', 53.42894, 14.55302),
  city(765876, 'Lublin', 'Lublin', 51.25058, 22.57009),
  city(3102014, 'Bydgoszcz', 'Bydgoszcz', 53.1235, 18.00762),
  city(776069, 'Białystok', 'Bialystok', 53.13333, 23.16433),
  city(3096472, 'Katowice', 'Katowice', 50.2597, 19.02173),
  city(759734, 'Rzeszów', 'Rzeszów', 50.04132, 21.99901),
  city(3083271, 'Toruń', 'Torun', 53.01375, 18.59814),
  city(769250, 'Kielce', 'Kielce', 50.87033, 20.62752),
  city(763166, 'Olsztyn', 'Olsztyn', 53.78376, 20.49272),
  city(3090048, 'Opole', 'Opole', 50.67119, 17.92604),
  city(3080165, 'Zielona Góra', 'Zielona Góra', 51.93548, 15.50643),
  city(3098722, 'Gorzów Wielkopolski', 'Gorzów Wielkopolski', 52.73371, 15.22505),
  city(764849, 'Mielec', 'Mielec', 50.28709, 21.4239),
  city(773380, 'Dębica', 'Dębica', 50.05146, 21.41141),
  city(760769, 'Radomyśl Wielki', 'Radomyśl Wielki', 50.19693, 21.27693)
]

function city(id: number, pl: string, en: string, latitude: number, longitude: number): MapCity {
  return { id, name: { pl, en }, latitude, longitude }
}

/** GET /api/map/cities query. */
export const mapCitiesQuerySchema = z.object({
  lang: languageSchema.default('en').meta({ description: 'Language of the names', example: 'pl' })
})
export type MapCitiesQuery = z.infer<typeof mapCitiesQuerySchema>

/** One hour at a city: what a marker shows. */
export const mapHourSchema = forecastHourSchema.pick({
  time: true,
  temperature: true,
  precipitation: true,
  weatherCode: true
})
export type MapHour = z.infer<typeof mapHourSchema>

export const mapCityForecastSchema = z.object({
  id: z.number().int(),
  name: z.string(),
  latitude: z.number(),
  longitude: z.number(),
  /** Null when there is no forecast for the city now. */
  forecast: z
    .object({
      /**
       * Offset of the local times in `hourly`. Cities are cached separately, so
       * around a clock change it can differ between them.
       */
      utcOffsetSeconds: z.number().int(),
      /**
       * The 48 hours from the one the forecast was fetched in, not from now: in
       * stale data the first ones are past. Lists can start at different hours,
       * so match hours by `time`.
       */
      hourly: z.array(mapHourSchema).length(FORECAST_HOURS)
    })
    .nullable()
})
export type MapCityForecast = z.infer<typeof mapCityForecastSchema>

export const mapCitiesResponseSchema = z.object({
  cities: z.array(mapCityForecastSchema),
  meta: z.object({
    /** ISO 8601 (UTC) time the oldest of the forecasts was fetched from the source. */
    fetchedAt: z.iso.datetime(),
    /** True when any forecast is past its freshness time (served from cache). */
    stale: z.boolean()
  })
})
export type MapCitiesResponse = z.infer<typeof mapCitiesResponseSchema>
