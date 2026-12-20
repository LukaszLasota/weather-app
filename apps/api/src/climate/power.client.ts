import { z } from 'zod'
import type { ClimateCell } from './climate-normals.store.js'
import type { DailyValues } from './normals.js'

const POWER_URL = 'https://power.larc.nasa.gov/api/temporal/daily/point'
/** 30 years of one point took 2.2 s (2026-12-20): a request may wait this long for it. */
export const POWER_TIMEOUT_MS = 10_000
/** The MERRA-2 grid NASA POWER serves: ½° of latitude, ⅝° of longitude. */
export const POWER_STEP = { latitude: 0.5, longitude: 0.625 } as const
/** Snow in cm from its water equivalent in mm (Open-Meteo's ratio: 7 cm of snow is 10 mm). */
const SNOW_CM_PER_MM = 0.7
const FILL_VALUE = -999

const PARAMETERS = 'T2M_MAX,T2M_MIN,T2M,PRECTOTCORR,PRECSNOLAND'

const series = z.record(z.string().regex(/^\d{8}$/), z.number())
const responseSchema = z.object({
  properties: z.object({
    parameter: z.object({
      T2M_MAX: series,
      T2M_MIN: series,
      T2M: series,
      PRECTOTCORR: series,
      PRECSNOLAND: series
    })
  })
})

/** NASA POWER did not answer, or answered with something unusable. */
export class PowerError extends Error {
  constructor(readonly kind: 'unavailable' | 'bad_response') {
    super(`NASA POWER ${kind}`)
    this.name = 'PowerError'
  }
}

/** The centre of the NASA POWER cell holding the point (no -0). */
export function powerCell(lat: number, lon: number): ClimateCell {
  const snap = (value: number, step: number) => {
    const snapped = Math.round(value / step) * step
    return snapped === 0 ? 0 : snapped
  }
  return {
    latitude: snap(lat, POWER_STEP.latitude),
    longitude: snap(lon, POWER_STEP.longitude)
  }
}

/**
 * The NASA POWER daily point API (keyless; MERRA-2 reanalysis). Asked once
 * per cell: its documentation asks for one request per cell and warns that
 * repeated requests for the same place may be blocked.
 */
export class PowerClient {
  constructor(
    private readonly fetchFn: typeof fetch = fetch,
    private readonly timeoutMs = POWER_TIMEOUT_MS
  ) {}

  /** Daily values at the cell's centre from `start` to `end` (YYYY-MM-DD), days in UTC. */
  async daily(cell: ClimateCell, start: string, end: string): Promise<DailyValues[]> {
    const url = new URL(POWER_URL)
    url.search = new URLSearchParams({
      parameters: PARAMETERS,
      community: 'AG',
      latitude: String(cell.latitude),
      longitude: String(cell.longitude),
      start: start.replaceAll('-', ''),
      end: end.replaceAll('-', ''),
      format: 'JSON',
      'time-standard': 'UTC'
    }).toString()

    let raw: unknown
    try {
      const response = await this.fetchFn(url, { signal: AbortSignal.timeout(this.timeoutMs) })
      if (!response.ok) throw new PowerError('unavailable')
      raw = await response.json()
    } catch (err) {
      if (err instanceof PowerError) throw err
      throw new PowerError('unavailable')
    }
    const parsed = responseSchema.safeParse(raw)
    if (!parsed.success) throw new PowerError('bad_response')
    const p = parsed.data.properties.parameter
    const value = (column: Record<string, number>, key: string) => {
      const v = column[key]
      return v === undefined || v === FILL_VALUE ? null : v
    }
    return Object.keys(p.T2M_MAX)
      .sort()
      .map((key) => {
        // PRECSNOLAND is land-only: -999 at a cell centre over the sea. Then the
        // day's precipitation counts as snow at a mean below freezing (an estimate).
        const mean = value(p.T2M, key)
        const rain = value(p.PRECTOTCORR, key)
        const snow =
          value(p.PRECSNOLAND, key) ??
          (mean === null || rain === null ? null : mean <= 0 ? rain : 0)
        return {
          date: `${key.slice(0, 4)}-${key.slice(4, 6)}-${key.slice(6)}`,
          temperatureMax: value(p.T2M_MAX, key),
          temperatureMin: value(p.T2M_MIN, key),
          temperatureMean: value(p.T2M, key),
          precipitation: value(p.PRECTOTCORR, key),
          snowfall: snow === null ? null : Math.round(snow * SNOW_CM_PER_MM * 100) / 100
        }
      })
  }
}
