import { z } from 'zod'
import { forecastHourSchema } from './forecast.js'
import { FORECAST_HOURS } from './limits.js'
import { languageSchema } from './places.js'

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
