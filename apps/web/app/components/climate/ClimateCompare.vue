<script setup lang="ts">
import type { ArchiveExtreme } from '@weatherhub/shared'
import { type ReadyArchive, differenceOf } from '~/utils/climate-archive'
import type { ComparePoint } from '~/utils/climate-chart'
import { compareArchives } from '~/utils/climate-compare'

// Two cities side by side: which one is warmer and which has warmed more,
// their years on one chart, and their numbers in one table.
const { a, b, names } = defineProps<{
  a: ReadyArchive
  b: ReadyArchive
  names: { a: string; b: string }
}>()
const { t } = useI18n()
const f = useFormat()
const yearsTitleId = useId()
const numbersTitleId = useId()

const comparison = computed(() => compareArchives(a, b))
const summary = computed(() => {
  const { recent, reference, a: first, b: second } = comparison.value
  const { kind, value } = differenceOf(first.mean, second.mean)
  return [
    kind === 'same'
      ? t('climate.compare.same', recent)
      : t('climate.compare.warmer', {
          ...recent,
          city: kind === 'warmer' ? names.a : names.b,
          value: f.temperatureDifference(value)
        }),
    t('climate.compare.change', {
      ...reference,
      a: names.a,
      changeA: f.temperatureDelta(first.change),
      b: names.b,
      changeB: f.temperatureDelta(second.change)
    })
  ].join(' ')
})

const points = computed<ComparePoint[]>(() =>
  comparison.value.a.years.map(({ year, mean }, i) => {
    const other = comparison.value.b.years[i]!.mean
    return {
      year,
      a: mean,
      b: other,
      tooltip: [
        String(year),
        `${names.a}: ${f.temperature(mean)}`,
        `${names.b}: ${f.temperature(other)}`
      ]
    }
  })
)
/** For screen readers, on the chart. */
const description = computed(() =>
  t('climate.compare.chart', { ...comparison.value.period, ...names, summary: summary.value })
)

const yearColumns = computed(() => [
  { label: t('climate.archive.year') },
  { label: names.a },
  { label: names.b },
  { label: t('climate.past.difference') }
])
// The latest first, as on a city's own page.
const yearRows = computed(() =>
  [...points.value].reverse().map((point) => ({
    key: point.year,
    cells: [
      String(point.year),
      f.temperature(point.a),
      f.temperature(point.b),
      f.temperatureDelta(differenceOf(point.a, point.b).value)
    ]
  }))
)

const rows = computed(() => {
  const { recent, reference, a: first, b: second } = comparison.value
  const both = (value: (side: typeof first) => { value: string; when?: string }) => [
    value(first),
    value(second)
  ]
  const record = ({ value, date }: ArchiveExtreme, format: (value: number) => string) => ({
    value: format(value),
    when: f.date(date)
  })
  return [
    {
      label: t('climate.compare.mean', recent),
      cells: both(({ mean }) => ({ value: f.temperature(mean) }))
    },
    {
      label: t('climate.compare.mean', reference),
      cells: both(({ trend }) => ({ value: f.temperature(trend.reference.mean) }))
    },
    {
      label: t('climate.compare.perDecade'),
      cells: both(({ trend }) => ({ value: f.temperatureTrend(trend.perDecade) }))
    },
    {
      label: t('climate.compare.precipitation', recent),
      cells: both(({ precipitation }) => ({ value: f.precipitation(precipitation) }))
    },
    {
      label: t('climate.archive.records.warmest'),
      cells: both(({ records }) => record(records.warmest, f.temperature))
    },
    {
      label: t('climate.archive.records.coldest'),
      cells: both(({ records }) => record(records.coldest, f.temperature))
    },
    {
      label: t('climate.archive.records.wettest'),
      cells: both(({ records }) => record(records.wettest, f.precipitation))
    },
    {
      label: t('climate.archive.records.warmestYear'),
      cells: both(({ records: { warmestYear } }) => ({
        value: f.temperature(warmestYear.mean),
        when: String(warmestYear.year)
      }))
    },
    {
      label: t('climate.archive.records.coldestYear'),
      cells: both(({ records: { coldestYear } }) => ({
        value: f.temperature(coldestYear.mean),
        when: String(coldestYear.year)
      }))
    }
  ]
})
const CELL = 'border-b border-border px-2 py-2 align-top sm:px-3'
</script>

<template>
  <div class="flex flex-col gap-6">
    <p class="rounded-2xl bg-accent-soft px-4 py-4 text-lead sm:px-6 sm:py-5">{{ summary }}</p>
    <section
      :aria-labelledby="yearsTitleId"
      class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-6"
    >
      <h2 :id="yearsTitleId" class="font-display text-lg font-bold sm:text-xl">
        {{ t('climate.archive.title', comparison.period) }}
      </h2>
      <UiChartBox :description="description" class="h-60 sm:h-72">
        <LazyClimateCompareChart :points="points" :description="description" />
      </UiChartBox>
      <UiChartTable
        :caption="t('climate.archive.caption', comparison.period)"
        :columns="yearColumns"
        :rows="yearRows"
      >
        <ul
          :aria-label="t('climate.week.legend')"
          class="flex flex-wrap gap-x-5 gap-y-2 text-caption text-muted"
        >
          <li class="flex items-center gap-1.5">
            <span aria-hidden="true" class="w-6 border-t-2 border-warm" />{{ names.a }}
          </li>
          <li class="flex items-center gap-1.5">
            <span aria-hidden="true" class="w-6 border-t-2 border-dashed border-accent" />{{
              names.b
            }}
          </li>
        </ul>
      </UiChartTable>
    </section>
    <section
      :aria-labelledby="numbersTitleId"
      class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-6"
    >
      <h2 :id="numbersTitleId" class="font-display text-lg font-bold sm:text-xl">
        {{ t('climate.compare.numbers') }}
      </h2>
      <!-- With text at 200% on a phone the two columns do not fit: the table scrolls,
           from the keyboard too, and not the page. -->
      <div role="group" :aria-labelledby="numbersTitleId" tabindex="0" class="overflow-x-auto">
        <table
          class="w-full border-separate border-spacing-0 text-sm"
          :aria-labelledby="numbersTitleId"
        >
          <thead>
            <tr>
              <td :class="CELL" class="hidden sm:table-cell" />
              <th scope="col" :class="CELL" class="w-1/2 text-left font-semibold sm:w-1/3">
                {{ names.a }}
              </th>
              <th scope="col" :class="CELL" class="w-1/2 text-left font-semibold sm:w-1/3">
                {{ names.b }}
              </th>
            </tr>
          </thead>
          <!-- On a phone the label takes a line of its own: three columns do not fit. -->
          <tbody v-for="row in rows" :key="row.label">
            <tr class="sm:hidden">
              <th colspan="2" scope="rowgroup" class="px-2 pt-2 text-left font-normal text-muted">
                {{ row.label }}
              </th>
            </tr>
            <tr>
              <th
                scope="row"
                :class="CELL"
                class="hidden text-left font-normal text-muted sm:table-cell"
              >
                {{ row.label }}
              </th>
              <td v-for="(cell, index) in row.cells" :key="index" :class="CELL">
                <span class="font-semibold whitespace-nowrap">{{ cell.value }}</span>
                <span v-if="cell.when" class="block text-muted">{{ cell.when }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <p class="text-caption text-muted">
        {{ t('climate.archive.note') }} {{ t('climate.archive.records.note') }}
      </p>
    </section>
  </div>
</template>
