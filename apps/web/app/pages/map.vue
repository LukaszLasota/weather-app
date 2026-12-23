<script setup lang="ts">
import { useHydrated } from '~/composables/useHydrated'
import { useMapCities } from '~/composables/useMapCities'
import { usePlaceForecast } from '~/composables/usePlaceForecast'
import { usePlayback } from '~/composables/usePlayback'
import { failureText } from '~/utils/failure-text'
import { cityValues, mapTimes, parseMapHour, parseMapPoint } from '~/utils/map'
import { coordsSlug, parsePlaceSlug } from '~/utils/place-slug'

// The weather map: the Polish cities of the API's list at one hour, picked with the slider
// (kept in the address as ?h=, hours from now), on the map and as a table. A
// click on a city or on any other point (?at=) shows the weather there now.
const { t, locale } = useI18n()
const route = useRoute()
const language = computed(() => (locale.value === 'pl' ? 'pl' : 'en'))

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
const chosen = computed(() => (point.value ? parsePlaceSlug(point.value) : null))
// Without a point there is no request. A look at the map is not a place viewed last.
const pointView = usePlaceForecast(
  computed(() => point.value ?? ''),
  language,
  { remember: false }
)
/** The prerendered page knows no point from the address. */
const hydrated = useHydrated()

let timer: ReturnType<typeof setTimeout> | undefined
/** The hour on its way into the address, to tell our own change from a link's. */
let writing: number | undefined
let leaving = false
function writeAddress() {
  clearTimeout(timer)
  if (leaving) return
  if (parseMapHour(route.query.h) === wanted.value && parseMapPoint(route.query.at) === point.value)
    return
  writing = wanted.value
  const query = {
    ...route.query,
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

const mapBox = useTemplateRef<HTMLElement>('mapBox')
const panel = useTemplateRef<{ show: () => void }>('panel')
/** The marker, or the map itself, that focus goes back to from the panel. */
let opener: HTMLElement | null = null

function choose(slug: string) {
  const active = document.activeElement as HTMLElement | null
  opener = mapBox.value?.contains(active) ? active : null
  point.value = slug
  writeAddress()
  void nextTick(() => panel.value?.show())
}
function closePoint() {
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
  if (status.value === 'loading') return t('map.loading')
  return current.value ? t('map.loaded') : ''
})
function onRetry() {
  retry()
  // The button goes away with the message: keep focus on the page, not on <body>.
  document.getElementById('main')?.focus()
}

const unsupported = ref(false)
const hasMap = computed(
  () => !unsupported.value && (current.value !== undefined || status.value === 'loading')
)

useHead({ title: () => `${t('map.title')} · WeatherHub` })
useSeoMeta({ description: () => t('map.description') })
</script>

<template>
  <div class="flex flex-col gap-6">
    <p role="status" class="sr-only">{{ statusText }}</p>
    <div class="flex flex-col gap-1">
      <h1 class="font-display text-title font-bold sm:text-title-lg">{{ t('map.title') }}</h1>
      <p class="text-muted">
        {{ t('map.intro') }} <template v-if="hasMap">{{ t('map.point.hint') }}</template>
      </p>
    </div>

    <UiAlert
      v-if="status === 'error'"
      :tone="failure?.kind === 'rate_limited' ? 'warning' : 'error'"
      urgent
    >
      <template #title>{{ t('place.error.title') }}</template>
      <p>{{ failureText(failure, t) }}</p>
      <UiButton class="mt-3" @click="onRetry">{{ t('place.error.retry') }}</UiButton>
    </UiAlert>
    <UiAlert v-else-if="status === 'ready' && !current" tone="warning" urgent>
      {{ t('map.outdated') }}
    </UiAlert>

    <div class="grid items-start gap-6 lg:grid-map">
      <div class="flex min-w-0 flex-col gap-3">
        <UiAlert v-if="unsupported" tone="warning" urgent>{{ t('map.unsupported') }}</UiAlert>
        <!-- A fixed height, so nothing moves when the map's code arrives. -->
        <div
          v-else-if="hasMap"
          ref="mapBox"
          class="h-105 overflow-hidden rounded-2xl border border-border bg-skeleton sm:h-160"
          @keydown.esc="closePoint"
        >
          <LazyWeatherMap
            :cities="current ? cities : []"
            :time="current?.local ?? ''"
            :chosen="chosen"
            @select="choose(String($event))"
            @pick="(lat, lon) => choose(coordsSlug(lat, lon))"
            @unsupported="unsupported = true"
          />
        </div>
        <MapTimeSlider
          v-if="current"
          v-model="picked"
          :times="times"
          :playing="playing"
          @toggle="toggle"
        />
        <UiSkeleton v-else-if="status === 'loading'" class="h-26 w-full" />
        <p v-if="current && !unsupported" class="text-caption text-muted">{{ t('map.more') }}</p>
      </div>
      <div class="flex min-w-0 flex-col gap-6">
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
      </div>
    </div>
  </div>
</template>
