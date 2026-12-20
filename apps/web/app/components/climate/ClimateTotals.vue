<script setup lang="ts">
import type { PastTotals } from '~/utils/climate'

// Precipitation and snowfall of the last 30 days against the normal. Snow
// only where it fell or usually falls; its amounts are estimates.
const { totals } = defineProps<{ totals: PastTotals }>()
const { t } = useI18n()
const f = useFormat()
const rainId = useId()
const snowId = useId()

const share = computed(() =>
  totals.precipitationNormal > 0
    ? f.percent((totals.precipitation / totals.precipitationNormal) * 100)
    : '—'
)
const wetNormal = computed(() =>
  new Intl.NumberFormat(f.tag.value, { maximumFractionDigits: 0 }).format(totals.wetDaysNormal)
)
const CARD = 'flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4 sm:p-6'
const BIG = 'font-display text-3xl font-bold'
</script>

<template>
  <section :aria-labelledby="rainId" :class="CARD">
    <h2 :id="rainId" class="font-display text-lg font-bold sm:text-xl">
      {{ t('climate.rain.title') }}
    </h2>
    <p :class="BIG">{{ f.precipitation(totals.precipitation) }}</p>
    <p>
      {{
        t('climate.rain.normal', {
          normal: f.precipitation(totals.precipitationNormal),
          share
        })
      }}
    </p>
    <p class="text-muted">
      {{ t('climate.rain.wet', { days: totals.wetDays, normal: wetNormal }) }}
    </p>
  </section>
  <section v-if="totals.showSnow" :aria-labelledby="snowId" :class="CARD">
    <h2
      :id="snowId"
      class="font-display flex flex-wrap items-center gap-2 text-lg font-bold sm:text-xl"
    >
      {{ t('climate.snow.title') }}
      <UiBadge class="font-sans text-xs">{{ t('climate.snow.estimate') }}</UiBadge>
    </h2>
    <p :class="BIG">{{ f.snow(totals.snowfall) }}</p>
    <p>{{ t('climate.snow.normal', { normal: f.snow(totals.snowfallNormal) }) }}</p>
  </section>
</template>
