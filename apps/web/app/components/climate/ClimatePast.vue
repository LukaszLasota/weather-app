<script setup lang="ts">
import type { ClimateResponse } from '@weatherhub/shared'
import { anomaly, pastOf, pastTotals } from '~/utils/climate'
import type { PastBar } from '~/utils/climate-chart'

// The 30 days before today: each day's mean temperature against the normal
// mean for that day, as bars above or below zero.
const { climate } = defineProps<{ climate: ClimateResponse }>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()

const period = computed(() =>
  climate.normals.status === 'ready' ? climate.normals.period : { from: 1991, to: 2020 }
)
const bars = computed<PastBar[]>(() =>
  pastOf(climate).map((day) => {
    const difference = anomaly(day)
    return {
      label: f.day(day.date, 'short'),
      difference,
      tooltip: [f.day(day.date, 'long'), f.temperatureDelta(difference)]
    }
  })
)
const description = computed(() => {
  const totals = pastTotals(pastOf(climate))
  return t('climate.past.chart', {
    mean: f.temperatureDelta(totals.meanAnomaly),
    warmer: totals.warmerDays,
    cooler: totals.days - totals.warmerDays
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
    <ul class="flex flex-wrap gap-x-5 gap-y-2 text-caption text-muted" aria-hidden="true">
      <li class="flex items-center gap-1.5">
        <span class="size-3 rounded-sm bg-warm" />{{ t('climate.past.warmer') }}
      </li>
      <li class="flex items-center gap-1.5">
        <span class="size-3 rounded-sm bg-accent" />{{ t('climate.past.cooler') }}
      </li>
    </ul>
  </section>
</template>
