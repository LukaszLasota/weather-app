<script setup lang="ts">
import { useForecast } from '~/composables/useForecast'
import { usePlaceName } from '~/composables/usePlaceName'
import { usePlacesStore } from '~/stores/places'
import { failureText } from '~/utils/failure-text'
import { placePath } from '~/utils/place-path'
import { placeSlug } from '~/utils/place-slug'
import { compassPoint } from '~/utils/units'
import { weatherKind } from '~/utils/weather-code'

// "Now" on the start page: the first saved place, else the place viewed
// last; nothing when there is neither (the list below then invites a search).
const places = usePlacesStore()
const { t, locale } = useI18n()
const f = useFormat()
const titleId = useId()

const source = computed(() => {
  const first = places.places[0]
  if (first) return { place: first, saved: true, slug: null as string | null }
  const last = places.lastPlace
  return last ? { place: last, saved: false, slug: last.slug } : null
})

const { forecast, status, failure, retry } = useForecast(() => source.value?.place ?? null)
// The forecast goes first: a missing name waits for it (none after a failure).
const name = usePlaceName(
  () => source.value?.place ?? null,
  () => status.value === 'ready'
)

const current = computed(() => forecast.value?.current ?? null)
const kind = computed(() => weatherKind(current.value?.weatherCode ?? null, current.value?.isDay))
const to = computed(() => {
  const s = source.value
  if (!s) return ''
  const slug = s.slug ?? placeSlug({ id: s.place.id!, name: name.value })
  return placePath(locale.value, slug)
})
const dataTime = computed(() =>
  forecast.value
    ? f.placeMoment(forecast.value.meta.currentFetchedAt, forecast.value.location.utcOffsetSeconds)
    : null
)
const wind = computed(() => {
  const c = current.value
  if (!c) return ''
  const point = compassPoint(c.windDirection)
  const speed = f.wind(c.windSpeed)
  return point && c.windSpeed !== null ? `${speed} ${t(`place.windFrom.${point}`)}` : speed
})
const details = computed(() => {
  const c = current.value
  return [
    { key: 'feelsLike', value: c ? f.temperature(c.apparentTemperature) : null },
    { key: 'wind', value: c ? wind.value : null },
    { key: 'precipitation', value: c ? f.precipitation(c.precipitation) : null },
    { key: 'humidity', value: c ? f.percent(c.humidity) : null }
  ]
})
</script>

<template>
  <section
    v-if="source"
    :aria-labelledby="titleId"
    class="flex flex-wrap items-center gap-6 rounded-2xl border border-border bg-surface p-5 sm:p-6"
  >
    <div class="flex flex-[1_1_18rem] flex-col gap-2.5">
      <h2 :id="titleId" class="font-display text-xl font-bold break-words">
        {{ t('home.now.title', { place: name }) }}
      </h2>
      <div v-if="status === 'error'" class="flex flex-col items-start gap-3">
        <p>{{ failureText(failure, t) }}</p>
        <UiButton @click="retry()">{{ t('place.error.retry') }}</UiButton>
      </div>
      <div v-else class="flex items-center gap-4">
        <WeatherIcon v-if="current" :kind="kind" :size="64" />
        <UiSkeleton v-else width="4rem" height="4rem" class="rounded-full" />
        <div class="flex flex-col">
          <p v-if="current" class="font-display text-5xl leading-none font-bold">
            {{ f.temperature(current.temperature) }}
          </p>
          <UiSkeleton v-else width="8rem" height="3rem" />
          <p v-if="current" class="mt-1.5">{{ t(`weather.${kind}`) }}</p>
          <UiSkeleton v-else width="10rem" height="1.5rem" class="mt-1.5" />
        </div>
      </div>
    </div>
    <dl v-if="status !== 'error'" class="grid flex-[1_1_22rem] grid-cols-2 gap-x-6 gap-y-3">
      <div v-for="item in details" :key="item.key">
        <dt class="text-[0.8125rem] text-muted">{{ t(`place.now.${item.key}`) }}</dt>
        <dd v-if="item.value !== null" class="font-semibold">{{ item.value }}</dd>
        <dd v-else><UiSkeleton width="5rem" height="1.5rem" /></dd>
      </div>
    </dl>
    <div class="flex flex-[1_1_100%] flex-wrap items-baseline justify-between gap-2">
      <p class="text-sm text-muted">
        {{ source.saved ? t('home.now.fromSaved') : t('home.now.fromLast') }}
        <template v-if="dataTime"> · {{ t('home.now.dataFrom', { time: dataTime }) }}</template>
      </p>
      <NuxtLink
        :to="to"
        :aria-label="t('home.now.fullFor', { place: name })"
        class="inline-flex min-h-11 items-center font-semibold text-accent no-underline"
      >
        {{ t('home.now.full') }} <span aria-hidden="true">&nbsp;→</span>
      </NuxtLink>
    </div>
  </section>
</template>
