<script setup lang="ts">
import type { ForecastResponse } from '@weatherhub/shared'
import type { PlaceForecastStatus, PlaceView } from '~/composables/usePlaceForecast'
import type { ApiFailure } from '~/utils/api'
import { failureText } from '~/utils/failure-text'
import { placePath } from '~/utils/place-path'
import { placeSlug } from '~/utils/place-slug'
import { weatherKind } from '~/utils/weather-code'

// The place picked on the map: its name (or coordinates) and the weather now,
// whatever hour the slider shows, with a link to its forecast.
const { slug, place, forecast, status, failure } = defineProps<{
  /** The place page's address: an id, or @lat,lon. */
  slug: string
  place: PlaceView | null
  forecast: ForecastResponse | null
  status: PlaceForecastStatus
  failure: ApiFailure | null
}>()
const emit = defineEmits<{ close: []; retry: [] }>()
const { t, locale } = useI18n()
const f = useFormat()
const panel = useTemplateRef<{ show: () => void; focus: () => void }>('panel')

const heading = computed(() => {
  if (status === 'not_found') return t('place.notFound.title')
  return place?.name ?? (status === 'loading' ? '' : t('map.point.picked'))
})
const where = computed(() => [place?.admin1, place?.country].filter(Boolean).join(', '))
const current = computed(() => forecast?.current ?? null)
const kind = computed(() => weatherKind(current.value?.weatherCode ?? null, current.value?.isDay))
const dataTime = computed(() =>
  forecast ? f.placeMoment(forecast.meta.currentFetchedAt, forecast.location.utcOffsetSeconds) : ''
)
const to = computed(() =>
  placePath(
    locale.value,
    place && place.id !== null ? placeSlug({ id: place.id, name: place.name }) : slug
  )
)
/** The weather in words: the icon says nothing to a screen reader. */
const conditions = computed(() =>
  current.value
    ? t('map.point.conditions', {
        weather: t(`weather.${kind.value}`),
        wind: f.windFrom(current.value)
      })
    : ''
)
/** Read out when the weather comes: focus is on the heading by then. Older data is not "now". */
const spoken = computed(() =>
  current.value && place
    ? t(forecast?.meta.stale ? 'map.point.spokenStale' : 'map.point.spoken', {
        place: place.name,
        time: dataTime.value,
        temperature: f.temperature(current.value.temperature),
        conditions: conditions.value
      })
    : ''
)

defineExpose({ show: () => panel.value?.show() })

function onRetry() {
  emit('retry')
  // The button goes away with the message.
  panel.value?.focus()
}
</script>

<template>
  <MapPanel ref="panel" :heading="heading" :where="where" @close="emit('close')">
    <p role="status" class="sr-only">{{ spoken }}</p>
    <p v-if="status === 'not_found'">{{ t('place.notFound.text') }}</p>
    <div v-else-if="status === 'error'" role="alert" class="flex flex-col items-start gap-3">
      <p>{{ failureText(failure, t) }}</p>
      <UiButton @click="onRetry">{{ t('place.error.retry') }}</UiButton>
    </div>
    <template v-else>
      <div class="flex items-center gap-3">
        <WeatherIcon v-if="current" :kind="kind" :size="48" />
        <UiSkeleton v-else round class="size-12" />
        <div class="flex min-w-0 grow flex-col">
          <p v-if="current" class="font-display text-title leading-tight font-bold">
            {{ f.temperature(current.temperature) }}
          </p>
          <UiSkeleton v-else class="h-lh w-24 font-display text-title leading-tight" />
          <p v-if="current">{{ conditions }}</p>
          <UiSkeleton v-else class="h-lh w-40 max-w-full" />
        </div>
      </div>
      <p v-if="dataTime" class="text-caption text-muted">
        {{
          t(forecast?.meta.stale ? 'map.point.dataFromStale' : 'map.point.dataFrom', {
            time: dataTime
          })
        }}
      </p>
      <UiSkeleton v-else class="h-lh w-32 text-caption" />
      <NuxtLink
        :to="to"
        :aria-label="place ? t('map.point.forecastFor', { place: place.name }) : undefined"
        class="inline-flex min-h-11 items-center self-start font-semibold text-accent no-underline"
      >
        {{ t('map.point.forecast') }} <span aria-hidden="true">&nbsp;→</span>
      </NuxtLink>
    </template>
  </MapPanel>
</template>
