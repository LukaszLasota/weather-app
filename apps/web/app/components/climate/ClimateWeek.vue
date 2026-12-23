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

const variable = ref<ClimateVariable>('max')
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

const columns = computed(() => [
  { label: t('climate.week.day') },
  { label: t('climate.week.value') },
  { label: t('climate.week.mean') },
  { label: t('climate.week.spread') },
  { label: t('climate.week.record') },
  { label: t('climate.week.verdict'), words: true }
])
const tableRows = computed(() =>
  rows.value.map((row) => ({
    key: row.date,
    cells: [
      row.long,
      f.temperature(row.value),
      f.temperature(row.normal?.mean ?? null),
      spread(row.normal),
      row.normal
        ? t('climate.records.value', {
            value: f.temperature(row.normal.record),
            year: row.normal.recordYear
          })
        : '—',
      { text: row.verdict ? t(`climate.verdict.${row.verdict}`) : '—', tone: row.tone }
    ]
  }))
)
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
        class="flex flex-wrap gap-1 rounded-xl border border-border p-1"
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
    <UiChartTable
      :caption="t('climate.week.caption', { name, ...period })"
      :columns="columns"
      :rows="tableRows"
    >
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
    </UiChartTable>
  </section>
</template>
