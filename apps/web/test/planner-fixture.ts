import type { AirResponse, ForecastResponse } from '@weatherhub/shared'
import { airFixture } from './air-fixture'
import { forecastFixture } from './forecast-fixture'

/** 14:10 in Kraków on Tuesday 13 April 2027: wind and rain now, better tomorrow. */
export const PLANNER_NOW = new Date('2027-04-13T12:10:00Z')

type Columns = Record<'temp' | 'feels' | 'chance' | 'rain' | 'gust' | 'damp' | 'smog', number[]>
/** Today from 14:00, tomorrow from 6:00 to 23:00 and the day after until 14:00. */
const DAYS: readonly { from: number; columns: Columns }[] = [
  {
    from: 14,
    columns: {
      temp: [13, 13, 12, 12, 11, 10, 9, 8, 7],
      feels: [8, 8, 8, 8, 8, 7, 6, 5, 4],
      chance: [45, 30, 20, 10, 5, 5, 5, 5, 5],
      rain: [0.3, 0, 0, 0, 0, 0, 0, 0, 0],
      gust: [55, 50, 46, 40, 34, 28, 22, 18, 15],
      damp: [78, 72, 70, 70, 72, 76, 82, 86, 88],
      smog: [28, 28, 28, 30, 32, 36, 42, 48, 52]
    }
  },
  {
    from: 6,
    columns: {
      temp: [4, 5, 7, 10, 12, 14, 15, 16, 17, 17, 14, 12, 12, 12, 11, 10, 9],
      feels: [2, 3, 5, 8, 11, 13, 14, 14, 15, 15, 11, 9, 10, 10, 9, 8, 7],
      chance: [5, 5, 5, 5, 5, 10, 10, 15, 20, 35, 75, 80, 55, 25, 15, 10, 10],
      rain: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0.1, 1.4, 2.2, 0.4, 0, 0, 0, 0],
      gust: [12, 12, 15, 18, 22, 26, 28, 30, 38, 44, 52, 48, 34, 26, 22, 20, 18],
      damp: [92, 90, 84, 74, 66, 60, 55, 52, 50, 55, 80, 90, 90, 86, 84, 86, 88],
      smog: [72, 78, 70, 55, 42, 35, 32, 30, 30, 30, 28, 26, 28, 36, 44, 50, 52]
    }
  },
  {
    from: 6,
    columns: {
      temp: [7, 8, 11, 14, 16, 18, 19, 20],
      feels: [5, 7, 10, 13, 15, 17, 18, 19],
      chance: [5, 5, 5, 5, 5, 5, 10, 10],
      rain: [0, 0, 0, 0, 0, 0, 0, 0],
      gust: [10, 10, 12, 14, 18, 20, 22, 24],
      damp: [90, 86, 76, 66, 60, 54, 50, 48],
      smog: [62, 66, 58, 48, 40, 34, 30, 28]
    }
  }
]

const pad = (n: number) => String(n).padStart(2, '0')
/** A value of the hour so many after midnight of the 13th; at night that of the nearest one. */
function valueAt(name: keyof Columns, hours: number): number {
  const { from, columns } = DAYS[Math.min(2, Math.max(0, Math.floor(hours / 24)))]!
  const list = columns[name]
  return list[Math.min(list.length - 1, Math.max(0, (hours % 24) - from))]!
}

/** What the API sends then: what falls and blows in an hour stands at its end. */
export function plannerForecast(
  change: (forecast: ForecastResponse) => void = () => {}
): ForecastResponse {
  return forecastFixture((forecast) => {
    forecast.location.utcOffsetSeconds = 7_200
    forecast.hourly = forecast.hourly.map((hour, i) => {
      const at = 14 + i
      const rain = valueAt('rain', at - 1)
      return {
        ...hour,
        time: `2027-04-${13 + Math.floor(at / 24)}T${pad(at % 24)}:00`,
        temperature: valueAt('temp', at),
        apparentTemperature: valueAt('feels', at),
        humidity: valueAt('damp', at),
        precipitationProbability: valueAt('chance', at - 1),
        precipitation: rain,
        windGusts: valueAt('gust', at - 1),
        weatherCode: rain > 0 ? 61 : 2
      }
    })
    forecast.daily = forecast.daily.map((day, i) => {
      const date = `2027-04-${13 + i}`
      return { ...day, date, sunrise: `${date}T05:50`, sunset: `${date}T19:31` }
    })
    const fetched = PLANNER_NOW.toISOString()
    forecast.meta = { currentFetchedAt: fetched, forecastFetchedAt: fetched, stale: false }
    change(forecast)
  })
}

export function plannerAir(change: Partial<AirResponse> = {}): AirResponse {
  const air = airFixture({}, PLANNER_NOW.getTime())
  const hours = air.hours.map(({ time }, i) => ({ time, europeanAqi: valueAt('smog', 14 + i) }))
  return { ...air, hours, ...change }
}

/** Tomorrow of it with rain and a gale all day. */
export function badTomorrow({ hourly }: ForecastResponse) {
  for (const hour of hourly)
    if (hour.time > '2027-04-14T06:00' && hour.time < '2027-04-15T00:00')
      Object.assign(hour, {
        precipitation: 3,
        precipitationProbability: 95,
        windGusts: 72,
        weatherCode: 63
      })
}
