<script setup lang="ts">
import type { StationTone } from '~/utils/map-layers'

// What the colours of a map layer mean, and how many there are of each.
const { shape } = defineProps<{
  items: { tone: StationTone; label: string; count: number }[]
  shape: 'area' | 'point'
}>()
const { t } = useI18n()

const POINT: Record<StationTone, string> = {
  none: 'bg-surface',
  calm: 'bg-map-calm',
  warning: 'bg-map-warning',
  severe: 'bg-map-severe',
  bad: 'bg-map-bad'
}
/** As see-through as the areas on the map. */
const AREA: Record<StationTone, string> = {
  none: 'bg-surface',
  calm: 'bg-map-calm/60',
  warning: 'bg-map-warning/60',
  severe: 'bg-map-severe/60',
  bad: 'bg-map-bad/60'
}
/** The sizes of the points on the map. */
const SIZE: Record<StationTone, string> = {
  none: 'size-2.5',
  calm: 'size-3',
  warning: 'size-3.5',
  severe: 'size-4',
  bad: 'size-5'
}
</script>

<template>
  <ul :aria-label="t('map.legend')" class="flex flex-wrap gap-x-4 gap-y-1 text-caption">
    <li v-for="{ tone, label, count } in items" :key="label" class="flex items-center gap-1.5">
      <span aria-hidden="true" class="flex w-5 justify-center">
        <span
          class="border border-text"
          :class="
            shape === 'area' ? ['h-3.5 w-5', AREA[tone]] : ['rounded-full', POINT[tone], SIZE[tone]]
          "
        />
      </span>
      {{ label }} ({{ count }})
    </li>
  </ul>
</template>
