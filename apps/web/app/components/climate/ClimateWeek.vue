<script setup lang="ts">
import type { ClimateResponse } from '@weatherhub/shared'
import { reading, verdictTone, weekOf, type ClimateVariable } from '~/utils/climate'
import type { WeekPoint } from '~/utils/climate-chart'

// Today and the 7 days after it on the band of their normal, for the high
// or the low; the same numbers as a table.
const { climate } = defineProps<{ climate: ClimateResponse }>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()
const tableId = useId()
const captionId = useId()

const variable = ref<ClimateVariable>('max')
const showTable = ref(false)
const CELL = 'border-b border-border px-3 py-2'
const TONE = { warm: 'text-warm', cool: 'text-accent', neutral: 'text-muted' } as const

const period = computed(() =>
  climate.normals.status === 'ready' ? climate.normals.period : { from: 1991, to: 2020 }
)
const name = computed(() => t(`climate.week.${variable.value}Name`))
const rows = computed(() =>
  weekOf(climate).map((day, i) => {
    const r = reading(day, variable.value)
    const normal =
      variable.value === 'max' ? day.normal?.temperatureMax : day.normal?.temperatureMin
    return {
      date: day.date,
      label: i === 0 ? t('climate.day.today') : f.day(day.date, 'short'),
      long: i === 0 ? t('climate.day.today') : f.day(day.date, 'long'),
      value: variable.value === 'max' ? day.actual.temperatureMax : day.actual.temperatureMin,
      normal: normal ?? null,
      verdict: r?.verdict ?? null,
      tone: r ? TONE[verdictTone(r.verdict)] : 'text-muted'
    }
  })
)
const points = computed<WeekPoint[]>(() =>
  rows.value.map((row) => ({
    label: row.label,
    value: row.value,
    mean: row.normal?.mean ?? null,
    p10: row.normal?.p10 ?? null,
    p90: row.normal?.p90 ?? null,
    tooltip: [
      row.long,
      `${t('climate.week.value')}: ${f.temperature(row.value)}`,
      `${t('climate.week.mean')}: ${f.temperature(row.normal?.mean ?? null)}`,
      `${t('climate.week.spread')}: ${spread(row.normal)}`
    ]
  }))
)
const outside = computed(
  () =>
    rows.value.filter((row) => row.verdict === 'muchWarmer' || row.verdict === 'muchCooler').length
)
const description = computed(() =>
  t('climate.week.chart', { name: name.value, count: outside.value })
)

function spread(normal: { p10: number; p90: number } | null) {
  return normal
    ? t('climate.week.spreadValue', {
        p10: f.temperature(normal.p10),
        p90: f.temperature(normal.p90)
      })
    : '—'
}
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-6"
  >
    <div class="flex flex-wrap items-center justify-between gap-3">
      <h2 :id="titleId" class="font-display text-lg font-bold sm:text-xl">
        {{ t('climate.week.title') }}
      </h2>
      <div
        role="group"
        :aria-label="t('climate.week.variable')"
        class="flex gap-1 rounded-xl border border-border p-1"
      >
        <button
          v-for="option in ['max', 'min'] as const"
          :key="option"
          type="button"
          :aria-pressed="variable === option"
          class="min-h-11 rounded-lg px-4 font-semibold"
          :class="variable === option ? 'bg-accent-soft text-accent' : 'text-text'"
          @click="variable = option"
        >
          {{ t(`climate.week.${option}`) }}
        </button>
      </div>
    </div>
    <!-- A fixed height, so nothing moves when the chart's code arrives. -->
    <div class="h-60 sm:h-64">
      <LazyClimateWeekChart :points="points" :description="description" />
    </div>
    <div class="flex flex-wrap items-center justify-between gap-3">
      <ul
        :aria-label="t('climate.week.legend')"
        class="flex flex-wrap gap-x-5 gap-y-2 text-caption text-muted"
      >
        <li class="flex items-center gap-1.5">
          <span aria-hidden="true" class="w-4 border-t-3 border-warm" />
          {{ t('climate.week.forecast') }}
        </li>
        <li class="flex items-center gap-1.5">
          <span aria-hidden="true" class="w-4 border-t-2 border-dashed border-text" />
          {{ t('climate.week.usual', period) }}
        </li>
        <li class="flex items-center gap-1.5">
          <span aria-hidden="true" class="h-3 w-3.5 bg-accent/20" />
          {{ t('climate.week.range') }}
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
      class="overflow-auto rounded-lg border border-border"
    >
      <table class="w-full border-separate border-spacing-0 text-sm">
        <caption :id="captionId" class="px-3 py-2.5 text-left font-semibold">
          {{
            t('climate.week.caption', { name, ...period })
          }}
        </caption>
        <thead class="bg-table-head text-muted">
          <tr>
            <th scope="col" :class="CELL" class="text-left font-semibold">
              {{ t('climate.week.day') }}
            </th>
            <th scope="col" :class="CELL" class="text-right font-semibold">
              {{ t('climate.week.value') }}
            </th>
            <th scope="col" :class="CELL" class="text-right font-semibold">
              {{ t('climate.week.mean') }}
            </th>
            <th scope="col" :class="CELL" class="text-right font-semibold">
              {{ t('climate.week.spread') }}
            </th>
            <th scope="col" :class="CELL" class="text-right font-semibold">
              {{ t('climate.week.record') }}
            </th>
            <th scope="col" :class="CELL" class="text-left font-semibold">
              {{ t('climate.week.verdict') }}
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="row in rows" :key="row.date">
            <th scope="row" :class="CELL" class="text-left font-semibold whitespace-nowrap">
              {{ row.long }}
            </th>
            <td :class="CELL" class="text-right whitespace-nowrap">
              {{ f.temperature(row.value) }}
            </td>
            <td :class="CELL" class="text-right whitespace-nowrap">
              {{ f.temperature(row.normal?.mean ?? null) }}
            </td>
            <td :class="CELL" class="text-right whitespace-nowrap">{{ spread(row.normal) }}</td>
            <td :class="CELL" class="text-right whitespace-nowrap">
              {{
                row.normal
                  ? t('climate.records.value', {
                      value: f.temperature(row.normal.record),
                      year: row.normal.recordYear
                    })
                  : '—'
              }}
            </td>
            <td :class="[CELL, row.tone]" class="font-semibold">
              {{ row.verdict ? t(`climate.verdict.${row.verdict}`) : '—' }}
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  </section>
</template>
