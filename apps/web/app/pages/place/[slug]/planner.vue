<script setup lang="ts">
import { nearPoland } from '@weatherhub/shared'
import { useAir } from '~/composables/useAir'
import { usePlaceForecast } from '~/composables/usePlaceForecast'
import { hourText, usePlannerText } from '~/composables/usePlannerText'
import { useTimed } from '~/composables/useTicks'
import { failureText } from '~/utils/failure-text'
import { focusPage } from '~/utils/focus'
import { placeNow } from '~/utils/local-time'
import { placePath } from '~/utils/place-path'
import {
  FIRST_HOUR,
  LAST_HOUR,
  betterDay,
  dayToPlan,
  plannerDays,
  smogKnown
} from '~/utils/planner'

// When it is best to go out: /<locale>/place/3094802-krakow/planner. The place
// and its forecast come as on its forecast page, and the ratings are worked out
// here, so they also work on a forecast the browser kept.
const route = useRoute()
const { t, locale } = useI18n()
const f = useFormat()
const text = usePlannerText()

const slug = computed(() => String(route.params.slug ?? ''))
const language = computed(() => (locale.value === 'pl' ? 'pl' : 'en'))
const { place, point, forecast, status, failure, retry } = usePlaceForecast(slug, language)
const airState = useAir(() => point.value)

/** The smog changes the ratings: they wait until it is there, or cannot be had. */
const airSettled = computed(() => ['ready', 'error'].includes(airState.status.value))
const days = useTimed((now) =>
  forecast.value && airSettled.value ? plannerDays(forecast.value, airState.air.value, now) : null
)
const placeTime = useTimed((now) =>
  forecast.value ? placeNow(forecast.value.location.utcOffsetSeconds, now) : ''
)

/** The date someone picked; it counts for as long as that day has hours to come. */
const picked = ref<string | null>(null)
watch(slug, () => (picked.value = null))
const day = computed(() => {
  if (!days.value) return null
  return (
    days.value.find(({ date }) => date === picked.value) ?? dayToPlan(days.value, placeTime.value)
  )
})
const date = computed({
  get: () => day.value?.date ?? '',
  set: (value) => (picked.value = value)
})

const loading = computed(
  () => status.value === 'loading' || (status.value === 'ready' && !days.value)
)
/** All of its hours are over: an old one, on a page left open. */
const over = computed(() => days.value !== null && !day.value)
const old = computed(() => {
  if (!forecast.value?.meta.stale) return null
  const { location, meta } = forecast.value
  return f.placeMoment(meta.forecastFetchedAt, location.utcOffsetSeconds)
})
const smog = computed(() => (day.value ? smogKnown(day.value) : 'all'))
const badWeather = computed(() => {
  const better = days.value && day.value ? betterDay(days.value, day.value) : null
  if (!better) return null
  return t('planner.badWeather', {
    reasons: text.reasons(better.reasons),
    better: text.better(better.day)
  })
})

const forecastLink = computed(() => placePath(locale.value, slug.value))
const name = computed(() => place.value?.name ?? null)
const inPoland = computed(
  () => point.value !== null && nearPoland(point.value.latitude, point.value.longitude)
)

const statusText = computed(() => {
  if (status.value === 'not_found') return t('place.notFound.title')
  if (loading.value) return t('planner.loading')
  return day.value ? t('planner.loaded') : ''
})

function onRetry() {
  retry()
  focusPage()
}

useHead({
  title: () =>
    name.value
      ? `${t('planner.pageTitle', { place: name.value })} · WeatherHub`
      : `${t('planner.title')} · WeatherHub`
})
</script>

<template>
  <div class="contents">
    <p role="status" class="sr-only">{{ statusText }}</p>
    <PlaceNotFound v-if="status === 'not_found'" />
    <div v-else class="flex flex-col gap-5">
      <p class="text-sm">
        <NuxtLink :to="forecastLink" class="font-semibold text-accent no-underline">
          <span aria-hidden="true">← </span
          >{{ name ? t('planner.back', { place: name }) : t('place.title') }}
        </NuxtLink>
      </p>
      <div class="flex min-w-0 flex-col gap-1.5">
        <h1 class="font-display text-title font-bold break-words sm:text-title-lg">
          <template v-if="name">{{ t('planner.pageTitle', { place: name }) }}</template>
          <template v-else-if="status === 'error'">{{ t('planner.title') }}</template>
          <template v-else>
            <span class="sr-only">{{ t('planner.title') }}</span>
            <UiSkeleton class="h-lh w-72" />
          </template>
        </h1>
        <p class="text-muted">
          {{ t('planner.intro', { from: hourText(FIRST_HOUR), to: hourText(LAST_HOUR) }) }}
        </p>
      </div>

      <UiAlert
        v-if="status === 'error'"
        :tone="failure?.kind === 'rate_limited' ? 'warning' : 'error'"
        urgent
        class="flex flex-col items-start gap-3"
      >
        <template #title>{{ t('place.error.title') }}</template>
        <p>{{ failureText(failure, t) }}</p>
        <UiButton variant="primary" @click="onRetry">{{ t('planner.retry') }}</UiButton>
      </UiAlert>
      <UiAlert v-else-if="over" tone="warning" class="flex flex-col items-start gap-3">
        <p>{{ t('planner.over') }}</p>
        <UiButton variant="primary" @click="onRetry">{{ t('planner.retry') }}</UiButton>
      </UiAlert>
      <div v-else-if="loading" class="flex flex-col gap-5" aria-hidden="true">
        <UiSkeleton class="h-22 w-lg" />
        <div class="grid items-start gap-4 lg:grid-planner lg:gap-6">
          <UiSkeleton class="h-150 w-full" />
          <UiSkeleton class="h-150 w-full max-lg:hidden" />
        </div>
      </div>
      <template v-else-if="days && day">
        <PlannerDays v-model="date" :days="days" />
        <UiAlert v-if="old" tone="warning">{{ t('planner.stale', { time: old }) }}</UiAlert>
        <UiAlert v-if="smog !== 'all'">{{ t(`planner.smog.${smog}`) }}</UiAlert>
        <UiAlert v-if="badWeather">{{ badWeather }}</UiAlert>
        <PlannerBoard :day="day">
          <PlannerRules />
          <p class="text-caption text-muted">
            <i18n-t v-if="inPoland" keypath="planner.sources.textPoland" scope="global">
              <template #warnings>
                <NuxtLinkLocale
                  :to="{ path: '/map', query: { layer: 'warnings' } }"
                  class="font-semibold text-accent"
                  >{{ t('planner.sources.warnings') }}</NuxtLinkLocale
                >
              </template>
            </i18n-t>
            <template v-else>{{ t('planner.sources.text') }}</template>
          </p>
        </PlannerBoard>
      </template>
    </div>
  </div>
</template>
