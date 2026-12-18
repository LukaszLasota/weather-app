<script setup lang="ts">
import { usePlaceForecast } from '~/composables/usePlaceForecast'
import { placeNow } from '~/utils/local-time'
import { retryWaitText } from '~/utils/retry-wait'

// The forecast for one place: /<locale>/place/3094802-krakow, or
// /<locale>/place/@50.06,19.94 for "my location". The static build has no
// page per place: the host serves the app shell and the browser loads the data.
const route = useRoute()
const { t, locale } = useI18n()
const f = useFormat()

const slug = computed(() => String(route.params.slug ?? ''))
const language = computed(() => (locale.value === 'pl' ? 'pl' : 'en'))
const { place, forecast, status, failure, retry } = usePlaceForecast(slug, language)

// "Add to my places" waits for the list of places (stage 2, task 9).
const canSave = false

/** The place's local date, to find today among the 16 days. */
const today = computed(() =>
  forecast.value ? placeNow(forecast.value.location.utcOffsetSeconds).slice(0, 10) : null
)
const todayForecast = computed(() => {
  const days = forecast.value?.daily ?? []
  return days.find((day) => day.date === today.value) ?? days[0] ?? null
})
const dataTime = computed(() =>
  forecast.value
    ? f.placeMoment(forecast.value.meta.currentFetchedAt, forecast.value.location.utcOffsetSeconds)
    : null
)

const errorText = computed(() => {
  const kind = failure.value?.kind
  if (kind === 'rate_limited') {
    const wait = retryWaitText(failure.value!.retryAfterSeconds, t)
    return wait ? t('place.error.rateLimited', { wait }) : t('place.error.rateLimitedSoon')
  }
  if (kind === 'unavailable') return t('place.error.unavailable')
  if (kind === 'network') return t('place.error.network')
  return t('place.error.failed')
})

const statusText = computed(() => {
  if (status.value === 'loading') return t('place.loading')
  if (status.value === 'not_found') return t('place.notFound.title')
  if (status.value === 'ready') return t('place.loaded')
  return ''
})

function onRetry() {
  retry()
  // The button goes away with the message: keep focus on the page, not on <body>.
  document.getElementById('main')?.focus()
}

useHead({
  title: () => {
    if (status.value === 'not_found') return `${t('place.notFound.title')} · WeatherHub`
    return `${place.value?.name ?? t('place.title')} · WeatherHub`
  }
})
</script>

<template>
  <div class="contents">
    <!-- One live region for every state, so "not found" is announced too
         (the branches below replace each other). -->
    <p role="status" class="sr-only">{{ statusText }}</p>
    <PlaceNotFound v-if="status === 'not_found'" />
    <div v-else class="flex flex-col gap-6">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <PlaceHeader :place="place" :loading="status === 'loading'" />
        <SavePlaceButton v-if="canSave && place" :saved="false" />
      </div>
      <UiAlert
        v-if="status === 'error'"
        :tone="failure?.kind === 'rate_limited' ? 'warning' : 'error'"
        urgent
        class="flex flex-col items-start gap-3"
      >
        <template #title>{{ t('place.error.title') }}</template>
        <p>{{ errorText }}</p>
        <UiButton variant="primary" @click="onRetry">{{ t('place.error.retry') }}</UiButton>
      </UiAlert>
      <StaleNotice v-if="forecast" :forecast="forecast" />
      <div
        v-if="status !== 'error'"
        :aria-busy="status === 'loading'"
        class="flex flex-wrap items-start gap-6"
      >
        <div class="flex min-w-0 flex-[999_1_35rem] flex-col gap-6">
          <CurrentConditions :current="forecast?.current ?? null" :data-time="dataTime" />
          <HourlySection
            :hours="forecast?.hourly ?? null"
            :utc-offset-seconds="forecast?.location.utcOffsetSeconds"
            :place-name="place?.name ?? null"
          />
          <DailyForecast :days="forecast?.daily ?? null" :today="today" />
        </div>
        <div class="flex min-w-0 flex-[1_1_20rem] flex-col gap-4">
          <SunCard :day="todayForecast" />
          <DataNote :timezone="forecast?.location.timezone ?? null" />
        </div>
      </div>
    </div>
  </div>
</template>
