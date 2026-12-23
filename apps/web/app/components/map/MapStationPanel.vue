<script setup lang="ts">
import type { AirStation, Gauge } from '@weatherhub/shared'
import { VOIVODESHIPS } from '@weatherhub/shared'
import { POLISH_INDEX } from '~/utils/air'
import { placePath } from '~/utils/place-path'
import { coordsSlug } from '~/utils/place-slug'

// The station picked on the map or in its table, of either kind, with what it
// shows and a link to the forecast for where it stands.
const { station } = defineProps<{ station: AirStation | Gauge }>()
const emit = defineEmits<{ close: [] }>()
const { t, locale } = useI18n()
const f = useFormat()
const panel = useTemplateRef<{ show: () => void }>('panel')
defineExpose({ show: () => panel.value?.show() })

const gauge = computed(() => ('river' in station ? station : null))
const air = computed(() => ('river' in station ? null : station))
const index = computed(() => {
  const reading = air.value?.reading
  if (!reading) return null
  const time = f.polishMoment(reading.measuredAt)
  return { ...POLISH_INDEX[reading.index]!, time }
})
const where = computed(() => {
  const voivodeship =
    station.voivodeship && VOIVODESHIPS[station.voivodeship][locale.value === 'pl' ? 'pl' : 'en']
  return [gauge.value && t('map.rivers.gauge', { name: gauge.value.name }), voivodeship]
    .filter(Boolean)
    .join(', ')
})
const to = computed(() => placePath(locale.value, coordsSlug(station.latitude, station.longitude)))
</script>

<template>
  <MapPanel
    ref="panel"
    :heading="gauge?.river ?? station.name"
    :where="where"
    @close="emit('close')"
  >
    <GaugeDetails v-if="gauge" :gauge="gauge" />
    <template v-else-if="index">
      <p>
        <span
          class="inline-block rounded-full border px-3 py-0.5 font-semibold"
          :class="index.color"
          >{{ t(`air.polish.${index.word}`) }}</span
        >
      </p>
      <p class="text-sm text-muted">{{ t('air.station.measured', { time: index.time }) }}</p>
    </template>
    <p v-else class="text-sm">{{ t('map.air.noIndex') }}</p>
    <NuxtLink
      :to="to"
      class="inline-flex min-h-11 items-center self-start font-semibold text-accent no-underline"
    >
      {{ t('map.stations.forecast') }} <span aria-hidden="true">&nbsp;→</span>
    </NuxtLink>
  </MapPanel>
</template>
