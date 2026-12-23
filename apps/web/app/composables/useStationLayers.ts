import type { AirStation, Gauge } from '@weatherhub/shared'
import { computed } from 'vue'
import type { StationRow } from '~/components/map/MapStationTable.vue'
import { INDEX_MAX_AGE_MS, POLISH_INDEX } from '~/utils/air'
import {
  type MapStation,
  type StationTone,
  airStation,
  isAirStations,
  gaugeName,
  isRivers,
  riverStation
} from '~/utils/map-layers'
import type { MapOverlay } from '~/utils/map-style'
import { READING_MAX_AGE_MS } from '~/utils/rivers'
import { useFormat } from './useFormat'
import { useApiData } from './useApiData'

interface Measured {
  reading: { measuredAt: string } | null
}

/** Until when the newest reading is one the API would still give; not at all without any. */
const lastHolds = (stations: readonly Measured[], maxAgeMs: number) =>
  Math.max(
    ...stations.map(({ reading }) => (reading ? Date.parse(reading.measuredAt) : -Infinity))
  ) + maxAgeMs

/** The stations, with only the readings the API would still give. */
const withCurrent = <S extends Measured>(stations: S[], now: number, maxAgeMs: number): S[] =>
  stations.map((station) =>
    station.reading && now - Date.parse(station.reading.measuredAt) > maxAgeMs
      ? { ...station, reading: null }
      : station
  )

/** The points of a layer: the worst are drawn last, over the others. */
const pointsOf = (stations: readonly MapStation[]): MapOverlay => ({
  kind: 'points',
  items: stations.toSorted((a, b) => a.rank - b.rank)
})

const countOf = (stations: readonly MapStation[], tone: StationTone) =>
  stations.filter((station) => station.tone === tone).length

/** The map's layer of the GIOŚ air quality stations. */
export function useAirLayer(shown: () => boolean, chosen: () => string | null) {
  const { t } = useI18n()
  const f = useFormat()
  const { data, status, stale, failure, retry } = useApiData(() => ({}), {
    path: '/api/air/stations',
    isAnswer: isAirStations,
    holdsUntil: ({ stations }) => lastHolds(stations, INDEX_MAX_AGE_MS),
    isStale: (answer) => answer.stale,
    prune: (answer, now) => ({
      ...answer,
      stations: withCurrent(answer.stations, now, INDEX_MAX_AGE_MS)
    }),
    shown
  })
  const rows = computed<StationRow[]>(() =>
    (data.value?.stations ?? []).map((station) => ({
      ...airStation(station),
      name: station.name,
      value: station.reading ? '' : t('map.air.none'),
      word: station.reading && t(`air.polish.${POLISH_INDEX[station.reading.index]!.word}`),
      extra: station.reading ? f.polishMoment(station.reading.measuredAt) : '—'
    }))
  )
  return {
    status,
    failure,
    retry,
    rows,
    overlay: computed(() => (data.value ? pointsOf(rows.value) : null)),
    legend: computed(() =>
      (['calm', 'warning', 'severe', 'bad', 'none'] as const).map((tone) => ({
        tone,
        label: t(`map.air.tone.${tone}`),
        count: countOf(rows.value, tone)
      }))
    ),
    staleSince: computed(() => (data.value && stale.value ? data.value.fetchedAt : null)),
    station: computed<AirStation | null>(
      () => data.value?.stations.find(({ id }) => String(id) === chosen()) ?? null
    )
  }
}

/** The map's layer of the IMGW river gauges. */
export function useRiversLayer(shown: () => boolean, chosen: () => string | null) {
  const { t } = useI18n()
  const f = useFormat()
  const { data, status, stale, failure, retry } = useApiData(() => ({}), {
    path: '/api/rivers',
    isAnswer: isRivers,
    holdsUntil: ({ gauges }) => lastHolds(gauges, READING_MAX_AGE_MS),
    isStale: (answer) => answer.stale,
    prune: (answer, now) => ({
      ...answer,
      gauges: withCurrent(answer.gauges, now, READING_MAX_AGE_MS)
    }),
    shown
  })
  const rows = computed<StationRow[]>(() =>
    (data.value?.gauges ?? []).map((gauge) => {
      const { reading } = gauge
      return {
        ...riverStation(gauge),
        name: gaugeName(gauge),
        value: reading ? f.level(reading.level) : t('map.rivers.none'),
        // Under both levels goes without saying.
        word: reading && reading.state !== 'normal' ? t(`map.rivers.word.${reading.state}`) : null,
        extra: f.levelChange(reading?.change24h ?? null)
      }
    })
  )
  return {
    status,
    failure,
    retry,
    rows,
    overlay: computed(() => (data.value ? pointsOf(rows.value) : null)),
    legend: computed(() =>
      (['calm', 'severe', 'bad', 'none'] as const).map((tone) => ({
        tone,
        label: t(`map.rivers.tone.${tone}`),
        count: countOf(rows.value, tone)
      }))
    ),
    staleSince: computed(() => (data.value && stale.value ? data.value.fetchedAt : null)),
    station: computed<Gauge | null>(
      () => data.value?.gauges.find(({ id }) => id === chosen()) ?? null
    )
  }
}
