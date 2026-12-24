<script setup lang="ts">
import type { ClimateNormal } from '@weatherhub/shared'

// The records of today's date in 1991–2020, for the grid cell.
const { date, normal, period } = defineProps<{
  date: string
  normal: ClimateNormal
  period: { from: number; to: number }
}>()
const { t, locale } = useI18n()
const f = useFormat()
const titleId = useId()

const dayMonth = computed(() =>
  new Intl.DateTimeFormat(f.tag.value ?? locale.value, {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC'
  }).format(new Date(`${date}T00:00:00Z`))
)
const rows = computed(() => [
  {
    key: 'max',
    value: f.temperature(normal.temperatureMax.record),
    year: normal.temperatureMax.recordYear,
    tone: 'text-warm'
  },
  {
    key: 'min',
    value: f.temperature(normal.temperatureMin.record),
    year: normal.temperatureMin.recordYear,
    tone: 'text-accent'
  },
  {
    key: 'precipitation',
    value: f.precipitation(normal.precipitation.record),
    year: normal.precipitation.recordYear,
    tone: ''
  },
  {
    key: 'snow',
    value: f.snow(normal.snowfall.record),
    year: normal.snowfall.recordYear,
    tone: ''
  }
])
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-6"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold sm:text-xl">
      {{ t('climate.records.title', { date: dayMonth }) }}
    </h2>
    <div class="@container">
      <dl class="grid grid-label-value gap-x-4 gap-y-2 @max-label-value:grid-cols-1">
        <template v-for="row in rows" :key="row.key">
          <dt>{{ t(`climate.records.${row.key}`) }}</dt>
          <dd class="text-right font-semibold @max-label-value:text-left" :class="row.tone">
            {{ t('climate.records.value', { value: row.value, year: row.year }) }}
          </dd>
        </template>
      </dl>
    </div>
    <p class="text-caption text-muted">{{ t('climate.records.note', period) }}</p>
  </section>
</template>
