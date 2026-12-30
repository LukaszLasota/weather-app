<script setup lang="ts">
import {
  type AJAXError,
  type ErrorEvent,
  GPUInitializationError,
  Map as MapLibre,
  type MapMouseEvent,
  Marker,
  type StyleSpecification,
  setWorkerUrl
} from 'maplibre-gl'
import 'maplibre-gl/dist/maplibre-gl.css'
// MapLibre looks for its worker next to its own file, which the bundle renames.
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url'
import { useGeolocation } from '~/composables/useGeolocation'
import { useThemeColors } from '~/composables/useThemeColors'
import { useSettingsStore } from '~/stores/settings'
import { markersWithRoom, type MapCityValue } from '~/utils/map'
import {
  OVERLAY,
  type MapOverlay,
  adaptMapStyle,
  mapStyleUrl,
  withOverlay
} from '~/utils/map-style'
import type { ParsedPlaceSlug } from '~/utils/place-slug'

// The map (MapLibre on OpenFreeMap tiles), loaded only by the map page. The
// markers are our own buttons, put into MapLibre's marker elements; those
// without room at the current zoom wait until it is closer (the table under
// the map has every city). The other layers are an `overlay` of areas or
// points, too many to be buttons: tables beside the map have them all.
// `select` is a city's marker, `item` an area or a point of the overlay,
// `pick` any other point of a map without one, `unsupported`: the browser
// has no WebGL 2.
const {
  cities,
  time,
  overlay = null,
  waiting = false,
  chosen = null
} = defineProps<{
  cities: MapCityValue[]
  time: string
  overlay?: MapOverlay | null
  /** The cities are on their way: the background waits, as it leaves out their labels. */
  waiting?: boolean
  /** What was selected or picked last: marked on the map. */
  chosen?: ParsedPlaceSlug | null
}>()
const emit = defineEmits<{
  select: [id: number]
  item: [id: string]
  pick: [lat: number, lon: number]
  unsupported: []
}>()
const { t, locale } = useI18n()
const settings = useSettingsStore()

const POLAND: [[number, number], [number, number]] = [
  [14.1, 49],
  [24.2, 54.9]
]
/** How close "my location" brings the map. */
const LOCATION_ZOOM = 9
/** Half a marker's first line: the point on the map is its middle. */
const MARKER_TOP = 12
/** A click waits this long: a second one makes it a double click, which only zooms. */
const PICK_DELAY_MS = 300
/** How far from a point of the overlay a click still means it, in pixels: 24 across. */
const POINT_REACH = 12

const colors = useThemeColors({
  outline: '--wh-text',
  border: '--wh-input-border',
  accent: '--wh-accent',
  none: '--wh-surface',
  calm: '--wh-map-calm',
  warning: '--wh-map-warning',
  severe: '--wh-map-severe',
  bad: '--wh-map-bad',
  text: '--wh-text',
  halo: '--wh-bg'
})

const container = useTemplateRef<HTMLElement>('container')
let map: MapLibre | undefined

const language = computed(() => (locale.value === 'pl' ? 'pl' : 'en'))
/** The background did not load; the markers work without it. */
const noBackground = ref(false)

/** The background as it came, to dress again when the layer changes. */
let loaded: { url: string; style: StyleSpecification } | null = null
/** The background on its way: it is dressed when it comes, with what the map shows by then. */
let coming: string | null = null
const dressed = (style: StyleSpecification) => {
  const names = settings.isDark ? colors.value : null
  return withOverlay(adaptMapStyle(style, language.value, cities, names), overlay, colors.value)
}

function setBackground({ now = false } = {}) {
  // The labels of the cities are left out: a first background waits for them.
  if (!map || (waiting && !loaded && !now)) return
  const url = mapStyleUrl(settings.isDark)
  if (loaded?.url === url) {
    map.setStyle(dressed(loaded.style))
    return
  }
  if (coming === url) return
  loaded = null
  coming = url
  // MapLibre compares a new style with the last one, or waits for it to load:
  // after a failure it has to start from nothing.
  if (noBackground.value) map.setStyle(null)
  noBackground.value = false
  map.setStyle(url, {
    transformStyle: (_, style) => {
      // An answer nobody waits for any more, as after a change of the theme.
      if (coming === url) {
        loaded = { url, style }
        coming = null
      }
      return dressed(style)
    }
  })
}

const EMPTY: StyleSpecification = { version: 8, sources: {}, layers: [] }
/** Without its background the map still shows our own layer. */
function loseBackground() {
  if (noBackground.value) return
  noBackground.value = true
  loaded = null
  coming = null
  // Not as a change of the style that did not load.
  if (overlay) drawAlone({ diff: false })
}
const drawAlone = (options?: { diff: boolean }) =>
  map?.setStyle(withOverlay(EMPTY, overlay, colors.value), options)

/** For other data. A missing background is not tried again for them: that takes the button or the theme. */
function redraw() {
  if (noBackground.value) drawAlone()
  else setBackground()
}

/**
 * Whether the background is missing: its style or the description of its
 * tiles did not load. A single tile or the icons are no reason for a message.
 */
function onMapError(event: ErrorEvent & { tile?: unknown; sourceId?: string }) {
  if (event.tile) return
  const error: unknown = event.error
  const { url } = error as Partial<AJAXError>
  // Either theme's: it can change while the first style is still on its way.
  const isStyle = url === mapStyleUrl(true) || url === mapStyleUrl(false)
  // An answer cut short: these errors come without an address.
  const isCut = error instanceof SyntaxError || error instanceof TypeError
  // Our own layer is not the background.
  const isTiles = event.sourceId !== undefined && event.sourceId !== OVERLAY
  if (isTiles || isStyle || (isCut && !event.sourceId)) loseBackground()
}

function retryBackground() {
  setBackground({ now: true })
  // The button goes away with the message.
  map?.getCanvas().focus()
}

interface Holder {
  id: number
  element: HTMLElement
  marker: Marker
}
const holders = shallowRef<Holder[]>([])
const crowded = shallowRef<ReadonlySet<number>>(new Set())
const byId = computed(() => new Map(cities.map((city) => [city.id, city])))

/**
 * MapLibre's element of a marker lets clicks through to the map: it is there
 * also while the button in it is hidden. The button takes its own.
 */
function markerElement(): HTMLElement {
  const element = document.createElement('div')
  element.className = 'pointer-events-none'
  return element
}

function placeMarkers() {
  if (!map) return
  for (const { marker } of holders.value) marker.remove()
  holders.value = cities.map(({ id, latitude, longitude }) => {
    const element = markerElement()
    const marker = new Marker({ element, anchor: 'top', offset: [0, -MARKER_TOP] })
      .setLngLat([longitude, latitude])
      .addTo(map!)
    return { id, element, marker }
  })
  // The buttons are in the elements, and have a size, after the next render.
  void nextTick(makeRoom)
}

const isChosen = (id: number) => chosen?.kind === 'id' && chosen.id === id

/**
 * Hides the markers without room: the one with the focus always stays, then
 * comes the chosen city, then the bigger ones.
 */
function makeRoom() {
  if (!map) return
  const rank = ({ id, element }: Holder) =>
    element.contains(document.activeElement) ? 0 : isChosen(id) ? 1 : 2
  const ordered = [...holders.value].sort((a, b) => rank(a) - rank(b))
  const room = markersWithRoom(
    ordered.map(({ element, marker }) => {
      const { x, y } = map!.project(marker.getLngLat())
      return { x, y: y - MARKER_TOP, width: element.offsetWidth, height: element.offsetHeight }
    })
  )
  const hidden = ordered.filter((_, i) => !room[i]).map(({ id }) => id)
  if (hidden.join() !== [...crowded.value].join()) crowded.value = new Set(hidden)
}

/** Tab also reaches the markers outside the view: the map moves to them. */
function reveal({ element, marker }: Holder) {
  const view = container.value!.getBoundingClientRect()
  const box = element.getBoundingClientRect()
  const inside =
    box.left >= view.left &&
    box.right <= view.right &&
    box.top >= view.top &&
    box.bottom <= view.bottom
  if (!inside) map?.easeTo({ center: marker.getLngLat() })
}

/** The marker of a picked point; a chosen city has its own. */
const pin = shallowRef<{ element: HTMLElement; marker: Marker } | null>(null)
function placePin() {
  if (!map) return
  pin.value?.marker.remove()
  pin.value = null
  if (chosen?.kind !== 'coords') return
  const element = markerElement()
  const marker = new Marker({ element, anchor: 'bottom' })
    .setLngLat([chosen.lon, chosen.lat])
    .addTo(map)
  pin.value = { element, marker }
}

let picking: ReturnType<typeof setTimeout> | undefined
function onMapClick({ lngLat, point, originalEvent }: MapMouseEvent) {
  // The clicks on the markers come here too.
  if (originalEvent.target !== map?.getCanvas()) return
  clearTimeout(picking)
  if (overlay) {
    const id = itemAt(point)
    if (id !== null) picking = setTimeout(() => emit('item', id), PICK_DELAY_MS)
    return
  }
  const { lat, lng } = lngLat.wrap()
  picking = setTimeout(() => emit('pick', lat, lng), PICK_DELAY_MS)
}

/** The overlay's area at a point of the screen, or its nearest point within a finger's reach. */
function itemAt({ x, y }: { x: number; y: number }): string | null {
  if (!map?.getLayer(OVERLAY)) return null
  const reach = overlay?.kind === 'points' ? POINT_REACH : 0
  const found = map.queryRenderedFeatures(
    [
      [x - reach, y - reach],
      [x + reach, y + reach]
    ],
    { layers: [OVERLAY] }
  )
  let nearest: string | null = null
  let shortest = Infinity
  for (const { geometry, properties } of found) {
    let distance = 0
    if (geometry.type === 'Point') {
      const at = map.project(geometry.coordinates as [number, number])
      distance = Math.hypot(at.x - x, at.y - y)
    }
    if (distance >= shortest) continue
    nearest = String(properties.id)
    shortest = distance
  }
  return nearest
}
function onSelect(id: number) {
  // A click on the map just before would take the city's place.
  clearTimeout(picking)
  emit('select', id)
}

const { locate, status: locating, error: locationError } = useGeolocation()
/** The visitor's marker on the map, once they asked for it. */
const here = shallowRef<{ element: HTMLElement; marker: Marker } | null>(null)
const located = ref(false)

async function showLocation() {
  if (locating.value === 'locating') return
  located.value = false
  try {
    const { lat, lon } = await locate()
    if (!map) return
    if (here.value) here.value.marker.setLngLat([lon, lat])
    else {
      const element = markerElement()
      here.value = { element, marker: new Marker({ element }).setLngLat([lon, lat]).addTo(map) }
    }
    map.flyTo({ center: [lon, lat], zoom: LOCATION_ZOOM })
    located.value = true
  } catch {
    // The message comes from `locationError`.
  }
}

onMounted(async () => {
  // Nuxt renders a .client component's template right after it is mounted.
  await nextTick()
  if (!container.value) return
  setWorkerUrl(workerUrl)
  try {
    map = new MapLibre({
      container: container.value,
      bounds: POLAND,
      fitBoundsOptions: { padding: 16 },
      // North stays up: a turned map has no use here and is easy to get lost in.
      dragRotate: false,
      pitchWithRotate: false,
      touchPitch: false,
      locale: {
        'Map.Title': t('map.canvas'),
        'AttributionControl.ToggleAttribution': t('map.attribution')
      }
    })
  } catch (error) {
    if (!(error instanceof GPUInitializationError)) throw error
    emit('unsupported')
    return
  }
  map.touchZoomRotate.disableRotation()
  map.keyboard.disableRotation()
  map.on('zoom', makeRoom)
  map.on('resize', makeRoom)
  map.on('error', onMapError)
  map.on('click', onMapClick)
  map.on('movestart', () => clearTimeout(picking))
  const pointer = (cursor: string) => () => (map!.getCanvas().style.cursor = cursor)
  map.on('mouseenter', OVERLAY, pointer('pointer'))
  map.on('mouseleave', OVERLAY, pointer(''))
  // A point from the address can be outside Poland.
  if (chosen?.kind === 'coords' && !map.getBounds().contains([chosen.lon, chosen.lat]))
    map.jumpTo({ center: [chosen.lon, chosen.lat] })
  placeMarkers()
  placePin()
  setBackground()
})
// Before the map is there these do nothing; it starts with what they watch.
watch(
  () => cities.map((city) => city.id).join(),
  () => {
    placeMarkers()
    redraw()
  }
)
watch([() => overlay, () => waiting], redraw)
watch(
  () => settings.isDark,
  () => setBackground()
)
// More rain can make a marker wider.
watch(() => cities, makeRoom, { flush: 'post' })
watch(
  () => chosen,
  () => {
    // Also a panel closed meanwhile must not open again.
    clearTimeout(picking)
    placePin()
    makeRoom()
  }
)
onBeforeUnmount(() => {
  clearTimeout(picking)
  map?.remove()
  map = undefined
})
</script>

<template>
  <div class="relative size-full">
    <div ref="container" class="weather-map size-full" />

    <Teleport v-for="holder in holders" :key="holder.id" :to="holder.element">
      <CityMarker
        v-if="byId.get(holder.id)"
        :city="byId.get(holder.id)!"
        :time="time"
        :selected="isChosen(holder.id)"
        :class="{ invisible: crowded.has(holder.id) }"
        @select="onSelect"
        @focus="reveal(holder)"
      />
    </Teleport>
    <Teleport v-if="here" :to="here.element">
      <span
        role="img"
        :aria-label="t('map.here')"
        class="block size-4 rounded-full border-2 border-surface bg-accent ring-2 ring-accent"
      />
    </Teleport>

    <Teleport v-if="pin" :to="pin.element">
      <svg
        role="img"
        :aria-label="t('map.point.pin')"
        class="block text-accent"
        width="32"
        height="40"
        viewBox="0 0 32 40"
      >
        <path
          d="M16 39C16 39 30 25 30 15a14 14 0 0 0-28 0c0 10 14 24 14 24Z"
          fill="currentColor"
          stroke="var(--wh-surface)"
          stroke-width="2"
        />
        <circle cx="16" cy="15" r="5" fill="var(--wh-surface)" />
      </svg>
    </Teleport>

    <!-- In a row on a phone, where a column would lie on Białystok. -->
    <div class="absolute top-3 right-3 flex gap-2 sm:flex-col">
      <UiIconButton :label="t('map.zoomIn')" @click="map?.zoomIn()">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path
            d="M12 5v14M5 12h14"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </UiIconButton>
      <UiIconButton :label="t('map.zoomOut')" @click="map?.zoomOut()">
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <path d="M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round" />
        </svg>
      </UiIconButton>
      <UiIconButton
        :label="locating === 'locating' ? t('search.locating') : t('map.locate')"
        :aria-disabled="locating === 'locating' || undefined"
        @click="showLocation"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="4" stroke="currentColor" stroke-width="2" />
          <path
            d="M12 2v3M12 19v3M2 12h3M19 12h3"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
          />
        </svg>
      </UiIconButton>
    </div>

    <div
      class="absolute top-17 right-3 left-3 flex flex-col items-start gap-2 sm:top-3 sm:right-17"
    >
      <UiAlert v-if="locationError" tone="warning" urgent>
        {{ t(`search.geo.${locationError}`) }}
      </UiAlert>
      <UiAlert v-if="noBackground" tone="warning" urgent>
        <p>{{ t('map.noBackground') }}</p>
        <UiButton class="mt-3" @click="retryBackground">{{ t('place.error.retry') }}</UiButton>
      </UiAlert>
    </div>
    <p role="status" class="sr-only">{{ located ? t('map.located') : '' }}</p>
  </div>
</template>

<style>
/* The page's font and colours instead of MapLibre's, which are for light maps only. */
.weather-map.maplibregl-map {
  font-family: var(--font-sans);
}
.weather-map .maplibregl-ctrl-attrib {
  background: var(--wh-surface);
  color: var(--wh-muted);
}
.weather-map .maplibregl-ctrl-attrib a {
  color: var(--wh-muted);
}
.dark .weather-map .maplibregl-ctrl-attrib-button {
  filter: invert(1);
}
</style>
