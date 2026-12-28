<script setup lang="ts">
import type { Gauge } from '@weatherhub/shared'

// What a river gauge shows: its level against the warning and alarm levels,
// and which way it went in a day. On the place's card and the map's panel.
const { gauge, stale = false } = defineProps<{
  gauge: Gauge
  /** IMGW does not answer: there may be a newer measurement. */
  stale?: boolean
}>()
const { t } = useI18n()
const f = useFormat()

const reading = computed(() => gauge.reading)
const measured = computed(() => {
  const at = reading.value?.measuredAt
  return at ? t('river.measured', { time: f.polishMoment(at) }) : ''
})
</script>

<template>
  <div class="flex flex-col gap-3">
    <template v-if="reading">
      <p class="flex flex-wrap items-center gap-x-3 gap-y-1">
        <span class="font-display text-3xl leading-tight font-bold">{{
          f.level(reading.level)
        }}</span>
        <RiverState :state="reading.state" />
      </p>
      <RiverScale :gauge="gauge" :reading="reading" />
      <RiverTrend :reading="reading" />
    </template>
    <p v-else class="text-sm">{{ t('river.noReading') }}</p>
    <GaugeLevels :gauge="gauge" />
    <p class="text-sm text-muted">
      <template v-if="measured">{{ measured }}. </template>
      <template v-if="stale">{{ t('river.stale') }} </template>
      {{ t('river.note') }}
    </p>
  </div>
</template>
