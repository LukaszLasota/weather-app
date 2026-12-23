<script setup lang="ts">
import { useMapCities } from '~/composables/useMapCities'
import { usePlayback } from '~/composables/usePlayback'
import { failureText } from '~/utils/failure-text'
import { cityValues, mapTimes, parseMapHour } from '~/utils/map'
import { placePath } from '~/utils/place-path'
import { placeSlug } from '~/utils/place-slug'

// The weather map: 18 Polish cities at one hour, picked with the slider
// (kept in the address as ?h=, hours from now), on the map and as a table.
const { t, locale } = useI18n()
const route = useRoute()

const { data, status, failure, now, retry } = useMapCities(() =>
  locale.value === 'pl' ? 'pl' : 'en'
)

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

// Once the slider rests: browsers limit how often the address may change.
let timer: ReturnType<typeof setTimeout> | undefined
/** The hour on its way into the address, to tell our own change from a link's. */
let writing: number | undefined
let leaving = false
watch([wanted, playing], () => {
  clearTimeout(timer)
  if (playing.value || leaving) return
  timer = setTimeout(() => {
    if (parseMapHour(route.query.h) === wanted.value) return
    writing = wanted.value
    void navigateTo(
      { query: { ...route.query, h: wanted.value || undefined }, hash: route.hash },
      { replace: true }
    )
  }, 300)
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
function openCity(id: number) {
  const city = cities.value.find((c) => c.id === id)
  if (city) void navigateTo(placePath(locale.value, placeSlug(city)))
}

useHead({ title: () => `${t('map.title')} · WeatherHub` })
useSeoMeta({ description: () => t('map.description') })
</script>

<template>
  <div class="flex flex-col gap-6">
    <p role="status" class="sr-only">{{ statusText }}</p>
    <div class="flex flex-col gap-1">
      <h1 class="font-display text-title font-bold sm:text-title-lg">{{ t('map.title') }}</h1>
      <p class="text-muted">{{ t('map.intro') }}</p>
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
          v-else-if="current || status === 'loading'"
          class="h-105 overflow-hidden rounded-2xl border border-border bg-skeleton sm:h-160"
        >
          <LazyWeatherMap
            :cities="current ? cities : []"
            :time="current?.local ?? ''"
            @select="openCity"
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
      <MapCityTable v-if="current" :cities="cities" :time="current.local" />
      <UiSkeleton v-else-if="status === 'loading'" class="h-180 w-full" />
    </div>
  </div>
</template>
