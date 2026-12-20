<script setup lang="ts">
import type { ClimateResponse } from '@weatherhub/shared'
import { anomaly, pastOf, pastTotals } from '~/utils/climate'
import type { PastBar } from '~/utils/climate-chart'

// The 30 days before today: each day's mean temperature against the normal
// mean for that day, as bars above or below zero, and the same as a table.
const { climate } = defineProps<{ climate: ClimateResponse }>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()
const tableId = useId()
const captionId = useId()

const showTable = ref(false)
const CELL = 'border-b border-border px-3 py-2'

const period = computed(() =>
  climate.normals.status === 'ready' ? climate.normals.period : { from: 1991, to: 2020 }
)
const rows = computed(() =>
  pastOf(climate).map((day) => ({
    date: day.date,
    short: f.day(day.date, 'short'),
    long: f.day(day.date, 'long'),
    mean: day.actual.temperatureMean,
    normal: day.normal?.temperatureMean.mean ?? null,
    difference: anomaly(day)
  }))
)
const bars = computed<PastBar[]>(() =>
  rows.value.map((row) => ({
    label: row.short,
    difference: row.difference,
    tooltip: [row.long, f.temperatureDelta(row.difference)]
  }))
)
const description = computed(() => {
  const totals = pastTotals(pastOf(climate))
  return t('climate.past.chart', {
    mean: f.temperatureDelta(totals.meanAnomaly),
    warmer: totals.warmerDays,
    cooler: totals.coolerDays
  })
})
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-6"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold sm:text-xl">
      {{ t('climate.past.title') }}
    </h2>
    <p class="text-muted">{{ t('climate.past.text', period) }}</p>
    <div class="h-56 sm:h-60">
      <LazyClimatePastChart :bars="bars" :description="description" />
    </div>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <ul class="flex flex-wrap gap-x-5 gap-y-2 text-caption text-muted" aria-hidden="true">
        <li class="flex items-center gap-1.5">
          <span class="size-3 rounded-sm bg-warm" />{{ t('climate.past.warmer') }}
        </li>
        <li class="flex items-center gap-1.5">
          <span class="size-3 rounded-sm bg-accent" />{{ t('climate.past.cooler') }}
        </li>
      </ul>
      <UiButton :aria-expanded="showTable" :aria-controls="tableId" @click="showTable = !showTable">
        {{ showTable ? t('place.hourly.hideTable') : t('place.hourly.showTable') }}
      </UiButton>
    </div>
    <!-- Focusable, so the table scrolls from the keyboard too. -->
    <div
      v-show="showTable"
      :id="tableId"
      role="region"
      :aria-labelledby="captionId"
      tabindex="0"
      class="max-h-90 overflow-auto rounded-lg border border-border"
    >
      <table class="w-full border-separate border-spacing-0 text-sm">
        <caption :id="captionId" class="px-3 py-2.5 text-left font-semibold">
          {{
            t('climate.past.caption')
          }}
        </caption>
        <thead class="sticky top-0 bg-table-head text-muted">
          <tr>
            <th scope="col" :class="CELL" class="text-left font-semibold">
              {{ t('climate.week.day') }}
            </th>
            <th scope="col" :class="CELL" class="text-right font-semibold">
              {{ t('climate.past.mean') }}
            </th>
            <th scope="col" :class="CELL" class="text-right font-semibold">
              {{ t('climate.past.normal') }}
            </th>
            <th scope="col" :class="CELL" class="text-right font-semibold">
              {{ t('climate.past.difference') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.date">
            <th scope="row" :class="CELL" class="text-left font-semibold whitespace-nowrap">
              {{ row.long }}
            </th>
            <td :class="CELL" class="text-right whitespace-nowrap">
              {{ f.temperature(row.mean) }}
            </td>
            <td :class="CELL" class="text-right whitespace-nowrap">
              {{ f.temperature(row.normal) }}
            </td>
            <td :class="CELL" class="text-right whitespace-nowrap">
              {{ f.temperatureDelta(row.difference) }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
