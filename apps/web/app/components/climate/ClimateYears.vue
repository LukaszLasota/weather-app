<script setup lang="ts">
import { type ReadyArchive, changeOf, trendLine } from '~/utils/climate-archive'
import type { YearPoint } from '~/utils/climate-chart'

// The mean temperature of a city year by year with its trend: a sentence
// that needs no statistics, the chart, and the same as a table.
const { archive } = defineProps<{ archive: ReadyArchive }>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()

const perDecade = computed(() => f.temperatureTrend(archive.trend.perDecade))
const change = computed(() => {
  const { kind, value } = changeOf(archive)
  const { recent, reference } = archive.trend
  return t(`climate.archive.change.${kind}`, {
    value: f.temperatureDifference(value),
    recentFrom: recent.from,
    recentTo: recent.to,
    from: reference.from,
    to: reference.to
  })
})
const points = computed<YearPoint[]>(() => {
  const trend = trendLine(archive.years, archive.trend.perDecade)
  return archive.years.map(({ year, mean }, i) => ({
    year,
    mean,
    trend: trend[i]!,
    tooltip: [
      String(year),
      `${t('climate.archive.mean')}: ${f.temperature(mean)}`,
      `${t('climate.archive.trend')}: ${f.temperature(trend[i]!)}`
    ]
  }))
})
const description = computed(() => {
  const { warmestYear, coldestYear } = archive.records
  return t('climate.archive.chart', {
    ...archive.period,
    perDecade: perDecade.value,
    warmest: warmestYear.year,
    warmestMean: f.temperature(warmestYear.mean),
    coldest: coldestYear.year,
    coldestMean: f.temperature(coldestYear.mean)
  })
})

const columns = computed(() => [
  { label: t('climate.archive.year') },
  { label: t('climate.archive.mean') },
  { label: t('climate.archive.max') },
  { label: t('climate.archive.min') },
  { label: t('climate.archive.precipitation') }
])
// The latest first: it is what most people look for.
const rows = computed(() =>
  [...archive.years].reverse().map(({ year, mean, warmest, coldest, precipitation }) => ({
    key: year,
    cells: [
      String(year),
      f.temperature(mean),
      f.temperature(warmest.value),
      f.temperature(coldest.value),
      f.precipitation(precipitation)
    ]
  }))
)
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-6"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold sm:text-xl">
      {{ t('climate.archive.title', archive.period) }}
    </h2>
    <p>
      {{ change }} {{ t('climate.archive.perDecade', { value: perDecade, ...archive.period }) }}
    </p>
    <!-- A fixed height, so nothing moves when the chart's code arrives. -->
    <div class="h-60 sm:h-64">
      <LazyClimateYearsChart :points="points" :description="description" />
    </div>
    <UiChartTable
      :caption="t('climate.archive.caption', archive.period)"
      :columns="columns"
      :rows="rows"
    >
      <ul
        :aria-label="t('climate.week.legend')"
        class="flex flex-wrap gap-x-5 gap-y-2 text-caption text-muted"
      >
        <li class="flex items-center gap-1.5">
          <span aria-hidden="true" class="w-4 border-t-2 border-warm" />
          {{ t('climate.archive.mean') }}
        </li>
        <li class="flex items-center gap-1.5">
          <span aria-hidden="true" class="w-4 border-t-2 border-dashed border-text" />
          {{ t('climate.archive.trend') }}
        </li>
      </ul>
    </UiChartTable>
    <p class="text-caption text-muted">{{ t('climate.archive.note') }}</p>
  </section>
</template>
