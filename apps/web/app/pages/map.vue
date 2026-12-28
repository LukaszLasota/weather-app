<script setup lang="ts">
import { useHydrated } from '~/composables/useHydrated'
import { useAirLayer, useRiversLayer } from '~/composables/useStationLayers'
import { useMapCities } from '~/composables/useMapCities'
import { usePlaceForecast } from '~/composables/usePlaceForecast'
import { usePlayback } from '~/composables/usePlayback'
import { useWarningTimes } from '~/composables/useWarningTimes'
import { useWarningsLayer } from '~/composables/useWarningsLayer'
import { failureText } from '~/utils/failure-text'
import { type MapLayer, parseMapLayer } from '~/utils/map-layers'
import { cityValues, mapTimes, parseMapHour, parseMapPoint } from '~/utils/map'
import { coordsSlug, parsePlaceSlug } from '~/utils/place-slug'
import { isCityCounty } from '~/utils/warnings'

// The map, one layer at a time (?layer=). The weather: the Polish cities of
// the API's list at one hour, picked with the slider (?h=, hours from now),
// on the map and as a table; a click on a city or on any other point (?at=)
// shows the weather there now. The others are IMGW's warnings, the GIOŚ air
// quality stations and the IMGW river gauges, each with its list or table.
const { t, locale } = useI18n()
const route = useRoute()
const language = computed(() => (locale.value === 'pl' ? 'pl' : 'en'))

/** The prerendered page knows nothing of the address but its path. */
const hydrated = useHydrated()
const wantedLayer = ref(parseMapLayer(route.query.layer))
const layer = computed<MapLayer>({
  get: () => (hydrated.value ? wantedLayer.value : 'weather'),
  set: (value) => {
    wantedLayer.value = value
    item.value = null
    point.value = null
    stop()
    writeAddress()
  }
})
const shows = (wanted: MapLayer) => () => layer.value === wanted

/** The county or the station picked on the other layers. */
const item = ref<string | null>(null)
const chosenItem = () => item.value
const warnings = useWarningsLayer(shows('warnings'), chosenItem)
const air = useAirLayer(shows('air'), chosenItem)
const rivers = useRiversLayer(shows('rivers'), chosenItem)
const stations = computed(() =>
  layer.value === 'air' ? air : layer.value === 'rivers' ? rivers : null
)
const station = computed(() => stations.value?.station.value ?? null)
const overlay = computed(() =>
  layer.value === 'warnings' ? warnings.overlay.value : (stations.value?.overlay.value ?? null)
)
const { moment } = useWarningTimes()

const { data, status, failure, now, retry } = useMapCities(() => language.value)

const times = computed(() => mapTimes(data.value?.cities ?? [], now.value))
const lastHour = () => Math.max(times.value.length - 1, 0)

/** The hour asked for; older data can end before it. */
const wanted = ref(parseMapHour(route.query.h))
const hour = computed({
  get: () => Math.min(wanted.value, lastHour()),
  set: (value) => (wanted.value = value)
})
const current = computed(() => times.value[hour.value])
const cities = computed(() => cityValues(data.value?.cities ?? [], current.value?.at))

const { playing, toggle, stop } = usePlayback(hour, lastHour)
/** Moving the slider by hand takes over from playing. */
const picked = computed({
  get: () => hour.value,
  set: (value) => {
    stop()
    hour.value = value
  }
})

/** The place chosen on the map, as a place page's address: an id or @lat,lon. */
const point = ref(parseMapPoint(route.query.at))
/** An address can have a point along with another layer, which has no use for it. */
const weatherPoint = computed(() => (layer.value === 'weather' ? point.value : null))
const chosen = computed(() => {
  if (station.value) {
    const { latitude: lat, longitude: lon } = station.value
    return { kind: 'coords', lat, lon } as const
  }
  return weatherPoint.value ? parsePlaceSlug(weatherPoint.value) : null
})
// Without a point there is no request. A look at the map is not a place viewed last.
const pointView = usePlaceForecast(
  computed(() => weatherPoint.value ?? ''),
  language,
  { remember: false }
)

let timer: ReturnType<typeof setTimeout> | undefined
/** The hour on its way into the address, to tell our own change from a link's. */
let writing: number | undefined
let leaving = false
function writeAddress() {
  clearTimeout(timer)
  if (leaving) return
  if (
    parseMapLayer(route.query.layer) === wantedLayer.value &&
    parseMapHour(route.query.h) === wanted.value &&
    parseMapPoint(route.query.at) === point.value
  )
    return
  writing = wanted.value
  const query = {
    ...route.query,
    layer: wantedLayer.value === 'weather' ? undefined : wantedLayer.value,
    h: wanted.value || undefined,
    at: point.value?.replace('@', '')
  }
  void navigateTo({ query, hash: route.hash }, { replace: true })
}
// Once the slider rests: browsers limit how often the address may change.
watch([wanted, playing], () => {
  clearTimeout(timer)
  if (!playing.value) timer = setTimeout(writeAddress, 300)
})
// The address of a page being left must not change: that would cancel leaving.
onBeforeRouteLeave(() => {
  leaving = true
  stop()
  clearTimeout(timer)
})
const offAfterEach = useRouter().afterEach((_to, _from, failure) => {
  if (failure) leaving = false
})
onBeforeUnmount(() => {
  offAfterEach()
  clearTimeout(timer)
})
// The address changed by a link, such as "Map" in the header.
watch(
  () => parseMapHour(route.query.h),
  (asked) => {
    if (asked !== writing) picked.value = asked
    writing = undefined
  }
)
watch(
  () => parseMapPoint(route.query.at),
  (asked) => (point.value = asked)
)
watch(
  () => parseMapLayer(route.query.layer),
  (asked) => {
    if (asked === wantedLayer.value) return
    wantedLayer.value = asked
    item.value = null
    stop()
  }
)

const mapBox = useTemplateRef<HTMLElement>('mapBox')
const panel = useTemplateRef<{ show: () => void }>('panel')
/** The marker, or the map itself, that focus goes back to from the panel. */
let opener: HTMLElement | null = null

/** Remembers where the focus was, and moves it to the panel once it is there. */
function openPanel() {
  const active = document.activeElement as HTMLElement | null
  // Also a name in the table under the map.
  opener = active === document.body ? null : active
  void nextTick(() => panel.value?.show())
}
function choose(slug: string) {
  point.value = slug
  writeAddress()
  openPanel()
}
function chooseItem(id: string) {
  item.value = id
  openPanel()
}
function closePoint() {
  item.value = null
  point.value = null
  writeAddress()
}
function closePanel() {
  closePoint()
  opener?.focus()
  // The marker can be gone or hidden by now.
  if (!opener || document.activeElement !== opener)
    (mapBox.value?.querySelector('canvas') ?? document.getElementById('main'))?.focus()
}

const statusText = computed(() => {
  if (layer.value === 'warnings') {
    const { status: listed } = warnings.everywhere.value
    if (listed === 'error') return ''
    return listed === 'loading' ? t('map.warnings.loading') : t('map.warnings.loaded')
  }
  if (stations.value) {
    if (stations.value.status.value === 'error') return ''
    const loading = stations.value.status.value === 'loading'
    return loading ? t('map.stations.loading') : t('map.stations.loaded')
  }
  if (status.value === 'loading') return t('map.loading')
  return current.value ? t('map.loaded') : ''
})
function onRetry(again: () => unknown) {
  void again()
  // The button goes away with the message: keep focus on the page, not on <body>.
  document.getElementById('main')?.focus()
}
const retryLayer = () =>
  layer.value === 'warnings' ? warnings.retry() : (stations.value?.retry ?? retry)()

const unsupported = ref(false)
/** The map's code could not be had: most likely there is no connection. */
const missing = ref(false)
const reload = () => location.reload()
const hasMap = computed(
  () =>
    !unsupported.value &&
    !missing.value &&
    (layer.value !== 'weather' || current.value !== undefined || status.value === 'loading')
)
/** What went wrong with the layer shown. */
const layerFailure = computed(() => {
  // Said once, by the map: its button loads the whole page again.
  if (missing.value) return null
  if (layer.value === 'warnings')
    return warnings.failed.value ? { title: t('warnings.failed'), reason: null } : null
  const { status: state, failure: reason } = stations.value ?? { status, failure }
  if (state.value !== 'error') return null
  const title = layer.value === 'weather' ? 'place.error.title' : `map.${layer.value}.failed`
  return { title: t(title), reason: reason.value }
})

const warningLegend = computed(() =>
  warnings.counts.value?.map(({ level, ...rest }) => ({
    ...rest,
    label: t('map.warnings.level', { level })
  }))
)
const countyName = computed(() => {
  const county = warnings.county.value?.county
  if (!county) return ''
  return t(isCityCounty(county) ? 'warnings.city' : 'warnings.county', { name: county.name })
})

useHead({ title: () => `${t('map.title')} · WeatherHub` })
useSeoMeta({ description: () => t('map.description') })
</script>

<template>
  <div class="flex flex-col gap-6">
    <p role="status" class="sr-only">{{ statusText }}</p>
    <div class="flex flex-col gap-1">
      <h1 class="font-display text-title font-bold sm:text-title-lg">{{ t('map.title') }}</h1>
      <p v-if="layer === 'weather'" class="text-muted">
        {{ t('map.intro') }} <template v-if="hasMap">{{ t('map.point.hint') }}</template>
      </p>
      <p v-else class="text-muted">{{ t(`map.${layer}.intro`) }}</p>
    </div>
    <MapLayerSwitch v-model="layer" />

    <UiAlert
      v-if="layerFailure"
      :tone="layerFailure.reason?.kind === 'rate_limited' ? 'warning' : 'error'"
      urgent
    >
      <template #title>{{ layerFailure.title }}</template>
      <p>
        {{ layerFailure.reason ? failureText(layerFailure.reason, t) : t('map.warnings.unknown') }}
      </p>
      <UiButton class="mt-3" @click="onRetry(retryLayer)">{{ t('place.error.retry') }}</UiButton>
    </UiAlert>
    <UiAlert
      v-else-if="layer === 'weather' && status === 'ready' && !current"
      tone="warning"
      urgent
    >
      {{ t('map.outdated') }}
    </UiAlert>

    <div class="grid items-start gap-6 lg:grid-map">
      <div class="flex min-w-0 flex-col gap-3">
        <UiAlert v-if="unsupported" tone="warning" urgent>{{
          t(layer === 'weather' ? 'map.unsupported' : 'map.stations.unsupported')
        }}</UiAlert>
        <UiAlert v-else-if="missing" tone="warning" urgent>
          <p>{{ t('map.missing') }}</p>
          <UiButton class="mt-3" @click="reload">{{ t('place.error.retry') }}</UiButton>
        </UiAlert>
        <!-- A fixed height, so nothing moves when the map's code arrives. -->
        <div
          v-else-if="hasMap"
          ref="mapBox"
          class="h-105 overflow-hidden rounded-2xl border border-border bg-skeleton sm:h-160"
          @keydown.esc="closePoint"
        >
          <MapBox @missing="missing = true">
            <LazyWeatherMap
              :cities="layer === 'weather' && current ? cities : []"
              :time="current?.local ?? ''"
              :overlay="overlay"
              :waiting="layer === 'weather' && !current"
              :chosen="chosen"
              @select="choose(String($event))"
              @pick="(lat, lon) => layer === 'weather' && choose(coordsSlug(lat, lon))"
              @item="chooseItem"
              @unsupported="unsupported = true"
            />
          </MapBox>
        </div>
        <template v-if="layer === 'weather'">
          <MapTimeSlider
            v-if="current"
            v-model="picked"
            :times="times"
            :playing="playing"
            @toggle="toggle"
          />
          <UiSkeleton v-else-if="status === 'loading'" class="h-26 w-full" />
          <p v-if="current && !unsupported" class="text-caption text-muted">{{ t('map.more') }}</p>
        </template>
        <template v-else-if="layer === 'warnings'">
          <MapLegend v-if="warningLegend" :items="warningLegend" shape="area" />
          <UiSkeleton
            v-else-if="warnings.everywhere.value.status === 'loading'"
            class="h-lh w-full"
          />
          <UiAlert v-if="warnings.noAreas.value && !unsupported" tone="warning" urgent>
            <p>{{ t('map.warnings.noAreas') }}</p>
            <UiButton class="mt-3" @click="onRetry(warnings.retryAreas)">{{
              t('place.error.retry')
            }}</UiButton>
          </UiAlert>
          <p v-if="warnings.staleSince.value" class="text-sm">
            {{ t('map.stations.stale', { time: moment(warnings.staleSince.value) }) }}
          </p>
          <p class="text-caption text-muted">{{ t('warnings.credit') }}</p>
        </template>
        <template v-else-if="stations">
          <MapLegend
            v-if="stations.status.value === 'ready'"
            :items="stations.legend.value"
            shape="point"
          />
          <UiSkeleton v-else-if="stations.status.value === 'loading'" class="h-lh w-full" />
          <p v-if="stations.staleSince.value" class="text-sm">
            {{ t('map.stations.stale', { time: moment(stations.staleSince.value) }) }}
          </p>
          <p class="text-caption text-muted">{{ t(`map.${layer}.credit`) }}</p>
        </template>
      </div>
      <div class="flex min-w-0 flex-col gap-6">
        <template v-if="layer === 'weather'">
          <MapPointPanel
            v-if="point && hydrated"
            ref="panel"
            :slug="point"
            :place="pointView.place.value"
            :forecast="pointView.forecast.value"
            :status="pointView.status.value"
            :failure="pointView.failure.value"
            @close="closePanel"
            @retry="pointView.retry"
          />
          <MapCityTable v-if="current" :cities="cities" :time="current.local" />
          <UiSkeleton v-else-if="status === 'loading'" class="h-180 w-full" />
        </template>
        <template v-else-if="layer === 'warnings'">
          <MapPanel
            v-if="warnings.county.value"
            ref="panel"
            :heading="countyName"
            @close="closePanel"
          >
            <PlaceWarnings :state="warnings.county.value" nested />
          </MapPanel>
          <MapWarningList :state="warnings.everywhere.value" :names="warnings.names.value" />
          <RiverWarnings :state="warnings.rivers.value" heading="h2" />
        </template>
        <template v-else-if="stations">
          <MapStationPanel v-if="station" ref="panel" :station="station" @close="closePanel" />
          <MapStationTable
            v-if="stations.status.value === 'ready'"
            :key="layer"
            :rows="stations.rows.value"
            :caption="t(`map.${layer}.caption`)"
            :columns="{
              name: t(`map.${layer}.column.name`),
              value: t(`map.${layer}.column.value`),
              extra: t(`map.${layer}.column.extra`)
            }"
            @select="chooseItem"
          />
          <UiSkeleton v-else-if="stations.status.value === 'loading'" class="h-180 w-full" />
        </template>
      </div>
    </div>
  </div>
</template>
