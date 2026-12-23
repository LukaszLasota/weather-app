<script setup lang="ts">
import type { MapTime } from '~/utils/map'

// The hour the map shows, from now on, and a button that plays the hours one
// after another. Playing starts only on click.
const { times, playing } = defineProps<{ times: MapTime[]; playing: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
const hour = defineModel<number>({ required: true })
const { t } = useI18n()
const f = useFormat()
const inputId = useId()

const last = computed(() => Math.max(times.length - 1, 0))
const local = computed(() => times[hour.value]?.local ?? null)
const ahead = (hours: number) =>
  hours === 0 ? t('map.time.now') : t('map.time.ahead', { n: hours })

const TICK_HOURS = 12
/** Where the middle of the slider's 1rem thumb is at a part of the way. */
const thumbAt = (part: number) => `calc(0.5rem + (100% - 1rem) * ${part})`
const ticks = computed(() =>
  times.flatMap((_, i) =>
    i % TICK_HOURS === 0 ? { label: ahead(i), left: thumbAt(i / Math.max(last.value, 1)) } : []
  )
)
</script>

<template>
  <div class="flex items-center gap-4 rounded-2xl border border-border bg-surface p-4 sm:px-5">
    <button
      type="button"
      :aria-label="playing ? t('map.time.pause') : t('map.time.play')"
      class="flex size-11 shrink-0 items-center justify-center rounded-full bg-accent text-on-accent"
      @click="emit('toggle')"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
        <path v-if="playing" d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor" />
        <path v-else d="M7 4.5v15l12-7.5-12-7.5Z" fill="currentColor" />
      </svg>
    </button>
    <div class="@container flex min-w-0 flex-1 flex-col gap-1">
      <div class="flex flex-wrap items-baseline justify-between gap-x-3">
        <label :for="inputId" class="text-caption text-muted">{{ t('map.time.label') }}</label>
        <span v-if="local" class="font-semibold">
          {{ ahead(hour) }} · {{ f.day(local, 'short') }} {{ f.time(local) }}
        </span>
      </div>
      <input
        :id="inputId"
        v-model.number="hour"
        type="range"
        min="0"
        :max="last"
        step="1"
        :aria-valuetext="
          local ? `${ahead(hour)}, ${f.day(local, 'long')}, ${f.time(local)}` : undefined
        "
        class="h-7 w-full cursor-pointer accent-accent"
      />
      <!-- The slider's value is read out from the input; these are for the eye. -->
      <div
        aria-hidden="true"
        class="relative hidden h-4 text-xs leading-4 whitespace-nowrap text-muted @map-ticks:block"
      >
        <span
          v-for="(tick, i) in ticks"
          :key="tick.label"
          class="absolute"
          :class="i > 0 ? '-translate-x-1/2' : 'left-0'"
          :style="i > 0 ? { left: tick.left } : undefined"
        >
          {{ tick.label }}
        </span>
      </div>
    </div>
  </div>
</template>
