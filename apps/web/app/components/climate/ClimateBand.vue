<script setup lang="ts">
import { position, scaleFor, verdictOf, verdictTone } from '~/utils/climate'

// One value on the band of its normal: the range of 8 years in 10 (10th to
// 90th percentile), a tick for the mean and one for the record. A picture
// with its own words (role="img"); the legend below repeats it for the eye.
// A `small` one, on a tile, has neither the record nor the legend.
const {
  value,
  normal,
  small = false
} = defineProps<{
  value: number
  small?: boolean
  normal: { mean: number; p10: number; p90: number; record: number; recordYear: number }
}>()
const { t } = useI18n()
const f = useFormat()

const scale = computed(() =>
  scaleFor([value, normal.p10, normal.p90, ...(small ? [] : [normal.record])])
)
const at = (v: number) => `${position(v, scale.value)}%`
const verdict = computed(() => verdictOf(value, normal))
const dotClass = computed(
  () => ({ warm: 'bg-warm', cool: 'bg-accent', neutral: 'bg-muted' })[verdictTone(verdict.value)]
)
const label = computed(() =>
  t(small ? 'climate.band.labelSmall' : 'climate.band.label', {
    value: f.temperature(value),
    verdict: t(`climate.verdict.${verdict.value}`),
    mean: f.temperature(normal.mean),
    p10: f.temperature(normal.p10),
    p90: f.temperature(normal.p90),
    record: f.temperature(normal.record),
    year: normal.recordYear
  })
)
</script>

<template>
  <div>
    <div role="img" :aria-label="label" class="relative h-10">
      <span class="absolute inset-x-0 top-4 h-2 rounded-full bg-track" />
      <span
        class="absolute top-3 h-4 rounded-full bg-accent/20"
        :style="{ left: at(normal.p10), width: `calc(${at(normal.p90)} - ${at(normal.p10)})` }"
      />
      <span class="absolute top-2 h-6 w-0.5 bg-text" :style="{ left: at(normal.mean) }" />
      <span
        v-if="!small"
        class="absolute top-3 h-4 w-0.5 bg-muted"
        :style="{ left: at(normal.record) }"
      />
      <span
        class="absolute top-2.5 -ml-2.5 size-5 rounded-full border-3 border-surface"
        :class="dotClass"
        :style="{ left: at(value) }"
      />
    </div>
    <ul
      v-if="!small"
      aria-hidden="true"
      class="mt-1 flex flex-wrap gap-x-5 gap-y-1.5 text-caption text-muted"
    >
      <li class="flex items-center gap-1.5">
        <span class="h-2.5 w-4.5 rounded-full bg-accent/20" />{{ t('climate.band.range') }}
      </li>
      <li class="flex items-center gap-1.5">
        <span class="h-3.5 w-0.5 bg-text" />{{ t('climate.band.mean') }}
      </li>
      <li class="flex items-center gap-1.5">
        <span class="size-3 rounded-full" :class="dotClass" />{{ t('climate.band.value') }}
      </li>
      <li class="flex items-center gap-1.5">
        <span class="h-2.5 w-0.5 bg-muted" />{{
          t('climate.band.record', { value: f.temperature(normal.record), year: normal.recordYear })
        }}
      </li>
    </ul>
  </div>
</template>
