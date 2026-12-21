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
const tableId = useId()
const captionId = useId()

const showTable = ref(false)

const summary = computed(() =>
  hours ? hourlySummary(hours, settings.temperatureUnit, f.tag.value, t) : ''
)

const rows = computed(() =>
  (hours ?? []).map((hour) => ({
    time: hour.time,
    label: `${f.day(hour.time, 'short')} ${f.time(hour.time)}`,
    temperature: f.temperature(hour.temperature),
    precipitation: f.precipitation(hour.precipitation),
    probability: f.percent(hour.precipitationProbability),
    wind: f.wind(hour.windSpeed)
  }))
)

const CELL = 'border-b border-border px-3 py-2'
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
    <UiSkeleton v-else class="h-lh w-full" />
    <!-- A fixed height, so nothing moves when the chart's code arrives. -->
    <div class="h-56 sm:h-60">
      <LazyHourlyChart
        v-if="hours"
        :hours="hours"
        :utc-offset-seconds="utcOffsetSeconds"
        :description="`${t('place.hourly.title')}. ${summary}`"
      />
      <UiSkeleton v-else class="size-full" />
    </div>
    <div class="flex flex-wrap items-center justify-between gap-3">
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
      <UiButton
        :disabled="!hours"
        :aria-expanded="showTable && !!hours"
        :aria-controls="tableId"
        @click="showTable = !showTable"
      >
        {{ showTable ? t('place.hourly.hideTable') : t('place.hourly.showTable') }}
      </UiButton>
    </div>
    <!-- Focusable, so the table scrolls from the keyboard too. -->
    <div
      v-show="showTable && hours"
      :id="tableId"
      role="region"
      :aria-labelledby="captionId"
      tabindex="0"
      class="max-h-90 overflow-auto rounded-lg border border-border"
    >
      <table class="w-full border-separate border-spacing-0 text-sm">
        <caption :id="captionId" class="px-3 py-2.5 text-left font-semibold">
          {{
            t('place.hourly.caption', { place: placeName ?? t('place.title') })
          }}
        </caption>
        <thead class="sticky top-0 bg-table-head text-muted">
          <tr>
            <th scope="col" :class="CELL" class="text-left font-semibold">
              {{ t('place.hourly.hour') }}
            </th>
            <th scope="col" :class="CELL" class="text-right font-semibold">
              {{ t('place.hourly.temperature') }}
            </th>
            <th scope="col" :class="CELL" class="text-right font-semibold">
              {{ t('place.hourly.precipitation') }}
            </th>
            <th scope="col" :class="CELL" class="text-right font-semibold">
              {{ t('place.hourly.probability') }}
            </th>
            <th scope="col" :class="CELL" class="text-right font-semibold">
              {{ t('place.hourly.wind') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.time">
            <th scope="row" :class="CELL" class="text-left font-semibold whitespace-nowrap">
              {{ row.label }}
            </th>
            <td :class="CELL" class="text-right whitespace-nowrap">{{ row.temperature }}</td>
            <td :class="CELL" class="text-right whitespace-nowrap">{{ row.precipitation }}</td>
            <td :class="CELL" class="text-right whitespace-nowrap">{{ row.probability }}</td>
            <td :class="CELL" class="text-right whitespace-nowrap">{{ row.wind }}</td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
