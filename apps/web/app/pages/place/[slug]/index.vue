<script setup lang="ts">
import { useAir } from '~/composables/useAir'
import { useClimate } from '~/composables/useClimate'
import { useNearestGauge } from '~/composables/useNearestGauge'
import { usePlaceForecast } from '~/composables/usePlaceForecast'
import {
  RIVER_WARNINGS_LOADING,
  WARNINGS_LOADING,
  usePlaceWarnings
} from '~/composables/usePlaceWarnings'
import { MAX_PLACES, usePlacesStore } from '~/stores/places'
import { placeNow } from '~/utils/local-time'
import { failureText } from '~/utils/failure-text'
import { focusPage } from '~/utils/focus'
import { climatePath, placePath } from '~/utils/place-path'
import { parsePlaceSlug } from '~/utils/place-slug'

// The forecast for one place: /<locale>/place/3094802-krakow, or
// /<locale>/place/@50.06,19.94 for "my location". The static build has no
// page per place: the host serves the app shell and the browser loads the data.
const route = useRoute()
const { t, locale } = useI18n()
const f = useFormat()

const slug = computed(() => String(route.params.slug ?? ''))
const language = computed(() => (locale.value === 'pl' ? 'pl' : 'en'))
const { place, forecast, status, failure, retry } = usePlaceForecast(slug, language)

// "Against the normal": asked for as soon as the place's position is known.
const climateState = useClimate(() => place.value)
const climateLink = computed(() => climatePath(placePath(locale.value, slug.value)))

const places = usePlacesStore()

// IMGW's warnings, for a place in Poland. A position is in its address and
// this browser knows where its own places are, so these need not wait for
// the place, nor go missing when it cannot be loaded.
const point = computed(() => {
  if (place.value) return place.value
  const target = parsePlaceSlug(slug.value)
  if (!target) return null
  if (target.kind === 'coords') return { latitude: target.lat, longitude: target.lon }
  return [...places.places, places.lastPlace].find((known) => known?.id === target.id) ?? null
})
const warnings = usePlaceWarnings(() => (point.value ? [point.value] : []))
/** Nobody knows yet where the place is. */
const unknown = computed(() => !point.value && status.value === 'loading')
/**
 * Until then, the room of what is only for Poland is held on the Polish page,
 * where most places are in Poland: else the page would jump when it comes.
 */
const maybePolish = computed(() => unknown.value && locale.value === 'pl')
const placeWarnings = computed(() =>
  maybePolish.value ? WARNINGS_LOADING : warnings.at(point.value)
)

const airState = useAir(() => point.value)
const airStatus = computed(() => (unknown.value ? 'loading' : airState.status.value))

// The nearest river gauge, for a place in Poland only.
const river = useNearestGauge(() => point.value)
const riverWarnings = computed(() =>
  maybePolish.value ? RIVER_WARNINGS_LOADING : warnings.riversAt(point.value)
)
const riverStatus = computed(() => {
  if (maybePolish.value) return 'loading'
  return riverWarnings.value.status === 'off' ? 'off' : river.status.value
})

// "Add to my places": only a place with an id (not "my location") can be kept.
const savable = computed(() => (place.value?.id ?? null) !== null)
const saved = computed(() => savable.value && places.has(place.value!.id!))
/** A place address (not "my location") will get the button: hold its room while loading. */
const savePending = computed(
  () => status.value === 'loading' && !place.value && parsePlaceSlug(slug.value)?.kind === 'id'
)
/** What the last click did; a full list is shown, the rest only announced. */
const saveMessage = ref<{ text: string; visible: boolean } | null>(null)
watch(slug, () => (saveMessage.value = null))

/** Says it again even when the text is the same (a second click on a full list). */
function say(text: string, visible: boolean) {
  saveMessage.value = null
  void nextTick(() => (saveMessage.value = { text, visible }))
}

function toggleSave() {
  const view = place.value
  if (!view || view.id === null) return
  if (places.has(view.id)) {
    places.remove(view.id)
    say(t('place.saveRemoved', { place: view.name }), false)
    return
  }
  // Names already learnt for this place (in the other language) come along.
  const known = places.lastPlace?.id === view.id ? places.lastPlace.names : {}
  const result = places.add({
    id: view.id,
    names: { ...known, [language.value]: view.name },
    admin1: view.admin1,
    country: view.country,
    latitude: view.latitude,
    longitude: view.longitude
  })
  if (result === 'full') say(t('place.saveFull', { max: MAX_PLACES }), true)
  else say(t('place.saveAdded', { place: view.name }), false)
}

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

const errorText = computed(() => failureText(failure.value, t))

const statusText = computed(() => {
  if (status.value === 'loading') return t('place.loading')
  if (status.value === 'not_found') return t('place.notFound.title')
  if (status.value === 'ready') return t('place.loaded')
  return ''
})

function onRetry() {
  retry()
  focusPage()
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
        <UiSkeleton v-if="savePending" class="h-11 w-52" />
        <div v-else-if="savable" class="flex flex-col items-start sm:items-end">
          <SavePlaceButton :saved="saved" @toggle="toggleSave" />
          <p
            role="status"
            :class="saveMessage?.visible ? 'mt-2 max-w-80 text-sm text-warning-text' : 'sr-only'"
          >
            {{ saveMessage?.text }}
          </p>
        </div>
      </div>
      <!-- Also when the forecast fails: a warning must not go with it. -->
      <PlaceWarnings :state="placeWarnings" />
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
      <div :aria-busy="status === 'loading'" class="flex flex-wrap items-start gap-6">
        <div v-if="status !== 'error'" class="flex min-w-0 grow-999 basis-140 flex-col gap-6">
          <CurrentConditions :current="forecast?.current ?? null" :data-time="dataTime" />
          <NormCard
            :climate="climateState.climate.value"
            :status="climateState.status.value"
            :failure="climateState.failure.value"
            :stalled="climateState.stalled.value"
            :climate-link="climateLink"
            @retry="climateState.retry"
          />
          <HourlySection
            :hours="forecast?.hourly ?? null"
            :utc-offset-seconds="forecast?.location.utcOffsetSeconds"
            :place-name="place?.name ?? null"
          />
          <DailyForecast :days="forecast?.daily ?? null" :today="today" />
        </div>
        <div class="flex min-w-0 grow basis-80 flex-col gap-4">
          <SunCard v-if="status !== 'error'" :day="todayForecast" />
          <!-- These two also when the forecast fails, the river with its warnings. -->
          <AirCard
            :air="airState.air.value"
            :status="airStatus"
            :stale="airState.stale.value"
            :utc-offset-seconds="forecast?.location.utcOffsetSeconds"
          />
          <RiverCard :gauge="river.gauge.value" :status="riverStatus" :stale="river.stale.value">
            <RiverWarnings :state="riverWarnings" />
          </RiverCard>
          <DataNote v-if="status !== 'error'" :timezone="forecast?.location.timezone ?? null" />
        </div>
      </div>
    </div>
  </div>
</template>
