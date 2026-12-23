<script setup lang="ts">
import type { PlaceView } from '~/composables/usePlaceForecast'
import { formatCoordinates } from '~/utils/units'

// The place's name as the page heading, and where it is under it. While the
// name loads, the heading says "Forecast" to screen readers and shows a
// placeholder of the name's size; when it failed to load, just "Forecast".
const { place, loading = false } = defineProps<{ place: PlaceView | null; loading?: boolean }>()
const { t } = useI18n()
const f = useFormat()

const details = computed(() => {
  if (!place) return ''
  const where = [place.admin1, place.country].filter(Boolean).join(', ')
  const coords = formatCoordinates(place.latitude, place.longitude, f.tag.value)
  // A position without a name has its coordinates as the heading.
  return [where, coords === place.name ? '' : coords].filter(Boolean).join(' · ')
})
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <h1 class="font-display text-title font-bold break-words sm:text-title-lg">
      <template v-if="place">{{ place.name }}</template>
      <template v-else-if="!loading">{{ t('place.title') }}</template>
      <template v-else>
        <span class="sr-only">{{ t('place.title') }}</span>
        <UiSkeleton class="h-lh w-56 max-w-full" />
      </template>
    </h1>
    <p v-if="details" class="text-sm text-muted sm:text-body">{{ details }}</p>
    <UiSkeleton v-else-if="loading && !place" class="h-lh w-80 max-w-full text-sm sm:text-body" />
  </div>
</template>
