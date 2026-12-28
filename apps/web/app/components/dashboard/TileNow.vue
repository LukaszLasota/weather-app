<script setup lang="ts">
import type { SavedPlace } from '@weatherhub/shared'
import { useForecast } from '~/composables/useForecast'
import { useTimed } from '~/composables/useTicks'
import { weatherKind } from '~/utils/weather-code'

// The weather now; the wide tile has its details too.
const { place, wide } = defineProps<{ place: SavedPlace; wide: boolean }>()
const { t } = useI18n()
const f = useFormat()
const { forecast, status, stale, failure, retry } = useForecast(() => place, { refresh: true })

const current = computed(() => forecast.value?.current ?? null)
const kind = computed(() => weatherKind(current.value?.weatherCode ?? null, current.value?.isDay))
const time = useTimed(() =>
  forecast.value
    ? f.placeMoment(forecast.value.meta.currentFetchedAt, forecast.value.location.utcOffsetSeconds)
    : null
)
const details = computed(() => {
  const c = current.value
  if (!c) return []
  return [
    { key: 'feelsLike', value: f.temperature(c.apparentTemperature) },
    { key: 'wind', value: f.windFrom(c) },
    { key: 'precipitation', value: f.precipitation(c.precipitation) },
    { key: 'humidity', value: f.percent(c.humidity) }
  ]
})
</script>

<template>
  <TileState :status="status" :failure="failure" :old="stale ? time : null" @retry="retry()">
    <template #loading>
      <div class="flex items-center gap-3">
        <UiSkeleton round class="size-13 shrink-0" />
        <UiSkeleton class="h-17 w-28" />
      </div>
      <UiSkeleton class="w-full" :class="wide ? 'h-24' : 'h-lh text-sm'" />
    </template>
    <div v-if="current" class="flex grow flex-wrap content-start items-start gap-x-8 gap-y-3">
      <div class="flex items-center gap-3 @max-icon-beside:flex-wrap">
        <WeatherIcon :kind="kind" :size="52" />
        <div class="min-w-0">
          <p class="font-display text-4xl leading-none font-bold">
            {{ f.largeTemperature(current.temperature) }}
          </p>
          <p class="mt-1.5">{{ t(`weather.${kind}`) }}</p>
        </div>
      </div>
      <dl
        v-if="wide"
        class="grid grow basis-60 grid-cols-2 gap-x-4 gap-y-2.5 @max-details:grid-cols-1"
      >
        <div v-for="item in details" :key="item.key">
          <dt class="text-caption text-muted">{{ t(`place.now.${item.key}`) }}</dt>
          <dd class="font-semibold">{{ item.value }}</dd>
        </div>
      </dl>
      <p v-else class="w-full text-sm text-muted">
        {{
          t('dashboard.now.summary', {
            feelsLike: f.temperature(current.apparentTemperature),
            wind: f.wind(current.windSpeed)
          })
        }}
      </p>
    </div>
    <p v-if="wide && !stale" class="text-caption text-muted">
      {{ t('dashboard.asOf', { time }) }}
    </p>
  </TileState>
</template>
