<script setup lang="ts">
import type { NearestGauge } from '@weatherhub/shared'
import type { DataStatus } from '~/composables/useApiData'

// The river gauge nearest to the place and what it shows. IMGW's warnings
// about rivers go in the slot.
const {
  gauge,
  status,
  stale = false
} = defineProps<{
  gauge: NearestGauge | null
  status: DataStatus
  /** There may be a newer measurement that could not be had. */
  stale?: boolean
}>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()

const IMGW_RIVERS = 'https://hydro.imgw.pl/'
</script>

<template>
  <section
    v-if="status !== 'off'"
    :aria-labelledby="titleId"
    class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-5"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold">{{ t('river.title') }}</h2>
    <div v-if="status === 'loading'" aria-busy="true" class="flex flex-col gap-3">
      <div>
        <UiSkeleton class="h-lh w-24" />
        <UiSkeleton class="h-lh w-56 max-w-full text-sm" />
      </div>
      <UiSkeleton class="h-9 w-28" />
      <UiSkeleton class="h-3 w-full" />
      <UiSkeleton class="h-lh w-48 text-sm" />
      <UiSkeleton class="h-11 w-full" />
      <UiSkeleton class="h-15 w-full" />
    </div>
    <p v-else-if="status === 'error'" class="text-sm">{{ t('river.failed') }}</p>
    <p v-else-if="!gauge" class="text-sm text-muted">{{ t('river.none') }}</p>
    <template v-else>
      <p>
        <span class="block font-semibold">{{ gauge.river ?? gauge.name }}</span>
        <span class="text-sm text-muted">
          {{ t('river.gauge', { name: gauge.name, distance: f.distance(gauge.distanceKm) }) }}
        </span>
      </p>
      <GaugeDetails :gauge="gauge" :stale="stale" />
    </template>
    <slot />
    <p class="text-sm text-muted">
      {{ t('river.credit') }}
      <a :href="IMGW_RIVERS" class="underline underline-offset-2">{{ t('river.link') }}</a>
    </p>
  </section>
</template>
