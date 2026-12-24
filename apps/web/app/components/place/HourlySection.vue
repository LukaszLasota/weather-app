<script setup lang="ts">
import type { ForecastHour } from '@weatherhub/shared'
import { useSettingsStore } from '~/stores/settings'
import { hourlySummary } from '~/utils/hourly-chart'

// The next 48 hours: a one-sentence summary, the chart (loaded lazily, in the
// browser only) and the same numbers as a table for anyone who cannot use the
// chart. Null hours while the forecast loads.
const {
  hours,
  utcOffsetSeconds = 0,
  placeName = null
} = defineProps<{
  hours: ForecastHour[] | null
  utcOffsetSeconds?: number
  placeName?: string | null
}>()
const { t } = useI18n()
const f = useFormat()
const settings = useSettingsStore()
const titleId = useId()

const summary = computed(() =>
  hours ? hourlySummary(hours, settings.temperatureUnit, f.tag.value, t) : ''
)
/** For screen readers, on the chart; null without data. */
const description = computed(() => (hours ? `${t('place.hourly.title')}. ${summary.value}` : null))

const rows = computed(
  () =>
    hours?.map((hour) => ({
      key: hour.time,
      cells: [
        `${f.day(hour.time, 'short')} ${f.time(hour.time)}`,
        f.temperature(hour.temperature),
        f.precipitation(hour.precipitation),
        f.percent(hour.precipitationProbability),
        f.wind(hour.windSpeed)
      ]
    })) ?? null
)

const columns = computed(() => [
  { label: t('place.hourly.hour') },
  { label: t('place.hourly.temperature') },
  { label: t('place.hourly.precipitation') },
  { label: t('place.hourly.probability') },
  { label: t('place.hourly.wind') }
])
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-6"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold sm:text-xl">
      {{ t('place.hourly.title') }}
    </h2>
    <p v-if="hours">{{ summary }}</p>
    <UiSkeleton v-else class="h-11 w-full sm:h-lh" />
    <UiChartBox :description="description" class="h-56 sm:h-60">
      <LazyHourlyChart
        v-if="hours && description"
        :hours="hours"
        :utc-offset-seconds="utcOffsetSeconds"
        :description="description"
      />
    </UiChartBox>
    <UiChartTable
      :caption="t('place.hourly.caption', { place: placeName ?? t('place.title') })"
      :columns="columns"
      :rows="rows"
    >
      <ul
        :aria-label="t('place.hourly.legend')"
        class="flex flex-wrap gap-x-5 gap-y-2 text-caption text-muted"
      >
        <li class="flex items-center gap-1.5">
          <span aria-hidden="true" class="w-4 border-t-3 border-warm" />
          {{ t('place.hourly.temperature') }}
        </li>
        <li class="flex items-center gap-1.5">
          <span aria-hidden="true" class="h-3 w-2.5 bg-accent" />
          {{ t('place.hourly.precipitationLegend') }}
        </li>
      </ul>
    </UiChartTable>
  </section>
</template>
