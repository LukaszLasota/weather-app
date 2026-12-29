<script setup lang="ts">
import { useClimate } from '~/composables/useClimate'
import { MAP_CITIES } from '@weatherhub/shared'
import { usePlaceForecast } from '~/composables/usePlaceForecast'
import { pastOf, pastTotals, todayOf } from '~/utils/climate'
import { failureText } from '~/utils/failure-text'
import { focusPage } from '~/utils/focus'
import { placePath } from '~/utils/place-path'
import { parsePlaceSlug } from '~/utils/place-slug'
import { formatCoordinates } from '~/utils/units'

// The climate of one place: /<locale>/place/3094802-krakow/climate. The place
// comes as on its forecast page (which also keeps it as the place viewed
// last); the climate is asked for once its position is known.
const route = useRoute()
const { t, locale } = useI18n()
const f = useFormat()

const slug = computed(() => String(route.params.slug ?? ''))
const language = computed(() => (locale.value === 'pl' ? 'pl' : 'en'))
const placeState = usePlaceForecast(slug, language)
const { place, point, status: placeStatus } = placeState
const { climate, status, stale, failure, stalled, retry } = useClimate(() => point.value)

/** A city with an archive since 1940; from the address, so nothing waits for the place. */
const city = computed(() => {
  const parsed = parsePlaceSlug(slug.value)
  const id = parsed?.kind === 'id' ? parsed.id : null
  return MAP_CITIES.find((city) => city.id === id) ?? null
})
const name = computed(() => place.value?.name ?? city.value?.name[language.value] ?? null)

const forecastLink = computed(() => placePath(locale.value, slug.value))
const normals = computed(() => climate.value?.normals ?? null)
const ready = computed(() => (normals.value?.status === 'ready' ? normals.value : null))
const today = computed(() => (climate.value ? todayOf(climate.value) : null))
const totals = computed(() => (climate.value ? pastTotals(pastOf(climate.value)) : null))
/** Nobody knows where the place is: nothing to ask the climate for. */
const placeFailed = computed(() => placeStatus.value === 'error' && !point.value)

/** The time of the days, when newer ones could not be had. */
const old = computed(() => {
  if (!stale.value || !climate.value) return null
  const { meta, location } = climate.value
  return f.placeMoment(meta.recentFetchedAt, location.utcOffsetSeconds)
})

const subtitle = computed(() => {
  if (!ready.value) return null
  const { source, period, cell } = ready.value
  return t('climate.subtitle', {
    ...period,
    source: t(`climate.source.${source}`),
    size: t(`climate.cellSize.${source}`),
    cell: formatCoordinates(cell.latitude, cell.longitude, f.tag.value)
  })
})

function onRetry(again: () => void) {
  again()
  focusPage()
}

const statusText = computed(() => {
  if (placeStatus.value === 'not_found') return t('place.notFound.title')
  if (placeFailed.value) return ''
  if (status.value === 'loading') return t('climate.loading')
  // The first answer; how the normals change after it, ClimateNotice says.
  if (status.value === 'ready') return t('climate.loaded')
  return ''
})

useHead({
  title: () =>
    name.value
      ? `${t('climate.pageTitle', { place: name.value })} · WeatherHub`
      : `${t('climate.title')} · WeatherHub`
})
</script>

<template>
  <div class="contents">
    <p role="status" class="sr-only">{{ statusText }}</p>
    <PlaceNotFound v-if="placeStatus === 'not_found'" />
    <div v-else class="flex flex-col gap-6">
      <p class="text-sm">
        <NuxtLink :to="forecastLink" class="font-semibold text-accent no-underline">
          <span aria-hidden="true">← </span
          >{{ name ? t('climate.back', { place: name }) : t('place.title') }}
        </NuxtLink>
      </p>
      <div class="flex min-w-0 flex-col gap-1.5">
        <h1 class="font-display text-title font-bold break-words sm:text-title-lg">
          <template v-if="name">{{ t('climate.pageTitle', { place: name }) }}</template>
          <template v-else-if="placeStatus === 'error'">{{ t('climate.title') }}</template>
          <template v-else>
            <span class="sr-only">{{ t('climate.title') }}</span>
            <UiSkeleton class="h-lh w-72" />
          </template>
        </h1>
        <p v-if="subtitle" class="text-sm text-muted sm:text-body">{{ subtitle }}</p>
      </div>

      <UiAlert v-if="placeFailed" tone="error" urgent class="flex flex-col items-start gap-3">
        <template #title>{{ t('climate.state.errorTitle') }}</template>
        <p>{{ failureText(placeState.failure.value, t) }}</p>
        <UiButton variant="primary" @click="onRetry(placeState.retry)">
          {{ t('climate.state.retry') }}
        </UiButton>
      </UiAlert>
      <template v-else>
        <ClimateNotice
          :climate="climate"
          :failure="status === 'error' ? failure : null"
          :stalled="stalled"
          @retry="onRetry(retry)"
        />
        <p v-if="old" class="text-sm">{{ t('climate.state.old', { time: old }) }}</p>
        <div v-if="climate && ready" class="rounded-2xl bg-accent-soft px-4 py-4 sm:px-6 sm:py-5">
          <ClimateSummary :climate="climate" />
        </div>
        <div
          v-if="climate && ready"
          :aria-busy="ready.pending && !stalled"
          class="flex flex-col gap-6"
        >
          <ClimateWeek :climate="climate" />
          <ClimatePast :climate="climate" />
          <div class="grid grid-cards gap-6">
            <ClimateTotals v-if="totals && totals.days > 0" :totals="totals" />
            <ClimateRecords
              v-if="today?.normal"
              :date="today.date"
              :normal="today.normal"
              :period="ready.period"
            />
          </div>
        </div>
        <div
          v-else-if="status === 'loading' || (normals?.status === 'preparing' && !stalled)"
          class="flex flex-col gap-6"
          aria-hidden="true"
        >
          <UiSkeleton class="h-20 w-full" />
          <UiSkeleton class="h-72 w-full" />
          <UiSkeleton class="h-64 w-full" />
        </div>
      </template>
      <!-- It goes by the address, so it is there also when the place could not be had. -->
      <ClimateArchive v-if="city" :id="city.id" />
      <ClimateAbout
        v-if="!placeFailed"
        :period="ready?.period ?? { from: 1991, to: 2020 }"
        :source="ready?.source ?? 'era5'"
      />
    </div>
  </div>
</template>
