<script setup lang="ts">
import { temperatureBand, type MapCityValue, type TemperatureBand } from '~/utils/map'
import { shownMm } from '~/utils/units'

// A city on the map: whole degrees on a colour from cold to hot (the number
// says the same, the colour only helps to scan), the name, and the rain when
// there is any. The rain line keeps its room, so markers do not change size
// from hour to hour. The button's name is its text, so what is seen is also
// what a voice command can say.
const { city, time, selected } = defineProps<{
  city: MapCityValue
  /** The chosen hour, in the cities' local time. */
  time: string
  /** Its weather is open in the panel. */
  selected?: boolean
}>()
const emit = defineEmits<{ select: [id: number] }>()
const { t } = useI18n()
const f = useFormat()

const BANDS: Record<TemperatureBand, string> = {
  freezing: 'border-accent bg-accent text-on-accent',
  cold: 'border-input-border bg-accent-soft text-text',
  mild: 'border-input-border bg-surface text-text',
  warm: 'border-input-border bg-warm-soft text-text',
  hot: 'border-warm bg-warm text-on-accent'
}
const band = computed(() => temperatureBand(city.hour?.temperature ?? null))
const wet = computed(() => shownMm(city.hour?.precipitation ?? 0) > 0)

/** What the marker shows without words, for screen readers. */
const spoken = computed(() => {
  if (!city.hour) return t('map.marker.noData')
  if (city.hour.precipitation === null) return f.time(time)
  return t(wet.value ? 'map.marker.wet' : 'map.marker.dry', { time: f.time(time) })
})
</script>

<template>
  <button
    type="button"
    :aria-current="selected || undefined"
    class="pointer-events-auto flex max-w-24 cursor-pointer flex-col items-center text-xs leading-4 font-semibold"
    @click="emit('select', city.id)"
  >
    <span
      class="flex h-6 min-w-11 items-center justify-center rounded-full border px-2 text-sm font-bold"
      :class="[
        BANDS[band ?? 'mild'],
        { 'ring-2 ring-text ring-offset-2 ring-offset-surface': selected }
      ]"
    >
      {{ f.degrees(city.hour?.temperature ?? null) }}
    </span>
    <span class="mt-0.5 rounded-sm bg-surface px-1 text-text">{{ city.name }}</span>
    <span class="rounded-sm bg-surface px-1 text-accent" :class="{ invisible: !wet }">
      {{ f.precipitation(city.hour?.precipitation ?? 0) }}
    </span>
    <span class="sr-only">{{ spoken }}</span>
  </button>
</template>
