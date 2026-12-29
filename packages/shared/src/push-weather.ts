// No schemas here: the web app takes these as values.

/** What of tomorrow's weather someone can ask to hear about. */
export const WEATHER_KINDS = ['frost', 'heat', 'wind', 'rain'] as const
export type WeatherKind = (typeof WEATHER_KINDS)[number]

/** From when each counts: below 0 °C, from 30 °C, gusts from 70 km/h, from 20 mm in the day. */
export const WEATHER_LIMITS = { frost: 0, heat: 30, wind: 70, rain: 20 } as const satisfies Record<
  WeatherKind,
  number
>
