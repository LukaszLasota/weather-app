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
  return [where, coords].filter(Boolean).join(' · ')
})
</script>

<template>
  <div class="flex min-w-0 flex-col gap-1.5">
    <h1
      class="font-display text-[2rem] leading-[1.15] font-bold break-words sm:text-[2.5rem] sm:leading-[1.1]"
    >
      <template v-if="place">{{ place.name }}</template>
      <template v-else-if="!loading">{{ t('place.title') }}</template>
      <template v-else>
        <span class="sr-only">{{ t('place.title') }}</span>
        <UiSkeleton width="14rem" height="2.75rem" />
      </template>
    </h1>
    <p v-if="place" class="text-sm text-muted sm:text-[0.9375rem]">{{ details }}</p>
    <UiSkeleton v-else-if="loading" width="20rem" height="1.4rem" class="max-w-full" />
  </div>
</template>
