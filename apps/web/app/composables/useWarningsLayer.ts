import { type CountyArea, voivodeshipOf } from '@weatherhub/shared'
import { computed, onMounted, shallowRef, watch } from 'vue'
import { loadCountyAreas } from '~/utils/county-areas'
import type { StationTone } from '~/utils/map-layers'
import type { MapOverlay } from '~/utils/map-style'
import { riverWarningsFor, warningsFor } from '~/utils/warnings'
import type { PlaceWarnings, RiverWarnings } from './usePlaceWarnings'
import { useWarnings } from './useWarnings'

const TONES = { 1: 'warning', 2: 'severe', 3: 'bad' } as const

/**
 * The map's layer of IMGW's warnings: the counties in the colour of their
 * most serious weather warning, and the lists. The warnings about rivers are
 * for catchments, whose borders we do not have: only a list.
 */
export function useWarningsLayer(shown: () => boolean, chosen: () => string | null) {
  const { meteo, hydro, status, now, known, look, restart } = useWarnings(shown)
  const areas = shallowRef<CountyArea[] | null>(null)
  /** The borders did not load: the lists work without them. */
  const noAreas = shallowRef(false)

  async function loadAreas() {
    if (areas.value || !shown()) return
    noAreas.value = false
    try {
      areas.value = await loadCountyAreas()
    } catch {
      noAreas.value = true
    }
  }
  onMounted(() => {
    void loadAreas()
    watch(shown, () => {
      look()
      void loadAreas()
    })
  })

  const warnings = computed(() => warningsFor(meteo.value?.warnings ?? [], null, now.value))
  const names = computed(() => new Map(areas.value?.map(({ code, name }) => [code, name])))

  // The time moves twice a minute: the same map as before unless a tone
  // changed, so that the counties are not drawn again for nothing.
  const tones = computed<ReadonlyMap<string, StationTone>>((before) => {
    const byCounty = new Map<string, StationTone>()
    // The most serious ones come first.
    for (const { level, counties } of warnings.value)
      for (const code of counties) if (!byCounty.has(code)) byCounty.set(code, TONES[level])
    const same =
      before?.size === byCounty.size &&
      [...byCounty].every(([code, tone]) => before.get(code) === tone)
    return same ? before : byCounty
  })
  const overlay = computed<MapOverlay | null>(() =>
    areas.value && meteo.value
      ? {
          kind: 'areas',
          items: areas.value.map(({ code, polygons }) => ({
            id: code,
            polygons,
            tone: tones.value.get(code) ?? 'none',
            chosen: code === chosen()
          }))
        }
      : null
  )

  /** The weather warnings everywhere. */
  const everywhere = computed(() => known('meteo', warnings.value))
  const rivers = computed<RiverWarnings>(() => ({
    ...known('hydro', riverWarningsFor(hydro.value?.warnings ?? [], null, now.value)),
    voivodeship: null
  }))

  /** The weather warnings for the chosen county. */
  const county = computed<PlaceWarnings | null>(() => {
    const code = chosen()
    const name = code && names.value.get(code)
    const voivodeship = code && voivodeshipOf(code)
    if (!code || !name || !voivodeship) return null
    return {
      ...known('meteo', warningsFor(meteo.value?.warnings ?? [], code, now.value)),
      county: { code, name, voivodeship }
    }
  })

  /** How many counties have each level as their most serious one; null while that is not known. */
  const counts = computed(() => {
    if (!meteo.value || everywhere.value.status === 'loading') return null
    const all = [...tones.value.values()]
    return ([1, 2, 3] as const).map((level) => ({
      level,
      tone: TONES[level],
      count: all.filter((tone) => tone === TONES[level]).length
    }))
  })

  /** The map has nothing to colour the counties by, which must not look like no warnings. */
  const failed = computed(() => status.value.meteo === 'error' && !meteo.value)
  /** When the warnings on the map are from, if newer ones could not be had. */
  const staleSince = computed(() =>
    meteo.value && (meteo.value.stale || status.value.meteo === 'error')
      ? meteo.value.fetchedAt
      : null
  )

  return {
    overlay,
    noAreas,
    retryAreas: loadAreas,
    failed,
    staleSince,
    retry: restart,
    everywhere,
    rivers,
    county,
    counts,
    names
  }
}
