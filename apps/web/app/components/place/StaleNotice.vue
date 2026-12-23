<script setup lang="ts">
import type { ForecastResponse } from '@weatherhub/shared'

// Shown when the API served data past its freshness time (it could not get
// newer ones in time). The time is the older of the two parts, in the place's time.
const { forecast } = defineProps<{ forecast: ForecastResponse }>()
const { t } = useI18n()
const f = useFormat()

const since = computed(() => {
  const { currentFetchedAt, forecastFetchedAt } = forecast.meta
  const older = Date.parse(currentFetchedAt) <= Date.parse(forecastFetchedAt)
  return f.placeMoment(
    older ? currentFetchedAt : forecastFetchedAt,
    forecast.location.utcOffsetSeconds
  )
})
</script>

<template>
  <UiAlert v-if="forecast.meta.stale" tone="info" class="flex items-start gap-3">
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      aria-hidden="true"
      class="mt-0.5 shrink-0"
    >
      <circle cx="12" cy="12" r="9" class="stroke-accent" stroke-width="2" />
      <path d="M12 7v5l3 2" class="stroke-accent" stroke-width="2" stroke-linecap="round" />
    </svg>
    <p>{{ t('place.stale', { time: since }) }}</p>
  </UiAlert>
</template>
