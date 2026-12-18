<script setup lang="ts">
import type { WeatherKind } from '~/utils/weather-code'

// Decorative: the weather is always written out next to the icon.
const { kind, size = 24 } = defineProps<{ kind: WeatherKind; size?: number }>()

const CLOUD = 'M7.5 19h9a4.5 4.5 0 0 0 0-9 6 6 0 0 0-11.3 2A3.5 3.5 0 0 0 7.5 19Z'
const RAIN_CLOUD = 'M7.5 15h9a4.5 4.5 0 0 0 0-9 6 6 0 0 0-11.3 2A3.5 3.5 0 0 0 7.5 15Z'
const SMALL_CLOUD = 'M9 21h8.5a3.5 3.5 0 0 0 0-7 5 5 0 0 0-9.3 1.7A2.7 2.7 0 0 0 9 21Z'
const SUN_RAYS =
  'M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8'
const SMALL_RAYS = 'M9 2v1.5M2.5 8.5H4M4.4 3.9l1 1M13.6 3.9l-1 1'
const MOON = 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z'
const SMALL_MOON = 'M13 10.5A4.8 4.8 0 0 1 6.5 4a4.8 4.8 0 1 0 6.5 6.5Z'
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 24 24"
    fill="none"
    aria-hidden="true"
    stroke-width="2"
    stroke-linecap="round"
    stroke-linejoin="round"
    class="shrink-0"
  >
    <template v-if="kind === 'clear'">
      <circle cx="12" cy="12" r="4.5" class="stroke-warm" />
      <path :d="SUN_RAYS" class="stroke-warm" />
    </template>
    <path v-else-if="kind === 'clear-night'" :d="MOON" class="stroke-accent" />
    <template v-else-if="kind === 'partly-cloudy'">
      <circle cx="9" cy="8.5" r="3.5" class="stroke-warm" />
      <path :d="SMALL_RAYS" class="stroke-warm" />
      <path :d="SMALL_CLOUD" class="stroke-accent" />
    </template>
    <template v-else-if="kind === 'partly-cloudy-night'">
      <path :d="SMALL_MOON" class="stroke-accent" />
      <path :d="SMALL_CLOUD" class="stroke-muted" />
    </template>
    <path v-else-if="kind === 'cloudy'" :d="CLOUD" class="stroke-muted" />
    <path v-else-if="kind === 'fog'" d="M4 8h16M6 12h12M4 16h16M7 20h10" class="stroke-muted" />
    <template v-else-if="kind === 'drizzle'">
      <path :d="RAIN_CLOUD" class="stroke-accent" />
      <path d="M8.5 19v.5M12.5 19v.5M16.5 19v.5" class="stroke-accent" />
    </template>
    <template v-else-if="kind === 'rain'">
      <path :d="RAIN_CLOUD" class="stroke-accent" />
      <path d="M9 18l-1 3M13 18l-1 3M17 18l-1 3" class="stroke-accent" />
    </template>
    <template v-else-if="kind === 'showers'">
      <circle cx="17.5" cy="5" r="2.5" class="stroke-warm" />
      <path :d="RAIN_CLOUD" class="stroke-accent" />
      <path d="M10 18l-1 3M14 18l-1 3" class="stroke-accent" />
    </template>
    <path
      v-else-if="kind === 'snow'"
      d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"
      class="stroke-accent"
    />
    <template v-else-if="kind === 'thunderstorm'">
      <path :d="RAIN_CLOUD" class="stroke-accent" />
      <path d="M12.5 15.5 10.5 19h3l-2 3.5" class="stroke-warm" />
    </template>
    <path v-else :d="CLOUD" class="stroke-muted" stroke-dasharray="2 3" />
  </svg>
</template>
