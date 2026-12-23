import type {
  AirStationsResponse,
  Gauge,
  AirStation,
  RiversResponse,
  VoivodeshipCode
} from '@weatherhub/shared'

/** What the map can show, one at a time; the first one is the default. */
export const MAP_LAYERS = ['weather', 'warnings', 'air', 'rivers'] as const
export type MapLayer = (typeof MAP_LAYERS)[number]

/** The layer in the page address (`?layer=air`); the weather when missing or unknown. */
export const parseMapLayer = (value: unknown): MapLayer =>
  MAP_LAYERS.find((layer) => layer === value) ?? 'weather'

/** How bad a station's value is, by the four colours of the page; `none` without a value. */
export type StationTone = 'none' | 'calm' | 'warning' | 'severe' | 'bad'

/** The colours of a word beside a value. */
export const TONE_CLASS: Record<StationTone, string> = {
  none: 'border-border text-muted',
  calm: 'border-info-border bg-info-bg text-text',
  warning: 'border-warning-border bg-warning-bg text-warning-text',
  severe: 'border-severe-border bg-severe-bg text-severe-text',
  bad: 'border-error-border bg-error-bg text-error-text'
}

const RANK: Record<StationTone, number> = { none: 0, calm: 1, warning: 2, severe: 3, bad: 4 }
const AIR_TONES = ['calm', 'calm', 'warning', 'severe', 'bad', 'bad'] as const
const RIVER_TONES = { normal: 'calm', warning: 'severe', alarm: 'bad' } as const

/** A measuring station, of either kind, as the map and its table need it. */
export interface MapStation {
  id: string
  latitude: number
  longitude: number
  voivodeship: VoivodeshipCode | null
  tone: StationTone
  /** Sorts the table: the worst first, those without a value last. */
  rank: number
}

export const airTone = ({ reading }: AirStation): StationTone =>
  reading ? AIR_TONES[reading.index]! : 'none'

export const riverTone = ({ reading }: Gauge): StationTone =>
  reading ? RIVER_TONES[reading.state] : 'none'

const place = ({ latitude, longitude, voivodeship }: AirStation | Gauge) => ({
  latitude,
  longitude,
  voivodeship
})

export const airStation = (station: AirStation): MapStation => ({
  ...place(station),
  id: String(station.id),
  tone: airTone(station),
  // By the index itself: very good and good share a colour.
  rank: station.reading ? station.reading.index + 1 : 0
})

export const riverStation = (gauge: Gauge): MapStation => ({
  ...place(gauge),
  id: gauge.id,
  tone: riverTone(gauge),
  rank: RANK[riverTone(gauge)]
})

/** "Wisłoka, Mielec 2"; the gauge alone where IMGW names no river. */
export const gaugeName = ({ river, name }: Gauge) => (river ? `${river}, ${name}` : name)

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null

/** Whether an answer has the shape the page reads (not, say, an HTML page from a misrouted /api). */
export const isAirStations = (body: unknown): body is AirStationsResponse =>
  isObject(body) &&
  Array.isArray(body.stations) &&
  body.stations.every((station) => isObject(station) && 'reading' in station)

export const isRivers = (body: unknown): body is RiversResponse =>
  isObject(body) &&
  Array.isArray(body.gauges) &&
  body.gauges.every((gauge) => isObject(gauge) && 'reading' in gauge)
