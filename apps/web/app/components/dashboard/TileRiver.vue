<script setup lang="ts">
import { type SavedPlace, canShow } from '@weatherhub/shared'
import { useNearestGauge } from '~/composables/useNearestGauge'
import type { RiverWarnings } from '~/composables/usePlaceWarnings'
import { useTimed } from '~/composables/useTicks'

// The river gauge nearest to the place; in the wide tile its levels and
// IMGW's warnings about rivers too, which the board asks for.
const { place, wide, warnings } = defineProps<{
  place: SavedPlace
  wide: boolean
  warnings: RiverWarnings
}>()
/** Handed on by name: with two parts there is no single root to inherit it. */
const emit = defineEmits<{ settled: [] }>()
const { t } = useI18n()
const f = useFormat()
const { gauge, status, stale, failure, retry } = useNearestGauge(() => place)

const reading = computed(() => gauge.value?.reading ?? null)
const measured = useTimed(() => (reading.value ? f.polishMoment(reading.value.measuredAt) : null))
const none = computed(() => {
  if (!canShow('river', place)) return t('dashboard.none.river')
  return status.value === 'ready' && !gauge.value ? t('river.none') : null
})
/** The gauge says nothing: the warnings do not depend on it. */
const alone = computed(() => status.value === 'error' || (status.value === 'ready' && !gauge.value))
</script>

<template>
  <TileState
    :status="status"
    :failure="failure"
    :none="none"
    :old="stale ? measured : null"
    @retry="retry()"
    @settled="emit('settled')"
  >
    <template #loading>
      <UiSkeleton class="h-lh w-40" />
      <UiSkeleton class="h-10 w-28" />
      <UiSkeleton class="h-3 w-full" />
      <UiSkeleton class="h-10 w-full" />
    </template>
    <div v-if="gauge" class="flex flex-wrap gap-x-8 gap-y-3">
      <div class="flex grow basis-52 flex-col gap-2.5">
        <p>
          <span class="block font-semibold" lang="pl">{{ gauge.river ?? gauge.name }}</span>
          <span class="text-sm text-muted">
            {{ t('river.gauge', { name: gauge.name, distance: f.distance(gauge.distanceKm) }) }}
          </span>
        </p>
        <template v-if="reading">
          <p class="flex flex-wrap items-center gap-x-3 gap-y-1">
            <span class="font-display text-title leading-tight font-bold">
              {{ f.level(reading.level) }}
            </span>
            <RiverState v-if="wide || reading.state !== 'normal'" :state="reading.state" />
          </p>
          <RiverScale :gauge="gauge" :reading="reading" />
          <RiverTrend :reading="reading" />
        </template>
        <p v-else class="text-sm">{{ t('river.noReading') }}</p>
      </div>
      <div v-if="wide" class="flex grow basis-52 flex-col gap-2.5 text-sm">
        <GaugeLevels :gauge="gauge" class="text-body" />
        <TileRiverWarnings :warnings="warnings" />
        <p v-if="measured && !stale" class="text-muted">
          {{ t('river.measured', { time: measured }) }}
        </p>
      </div>
    </div>
  </TileState>
  <TileRiverWarnings v-if="wide && alone" :warnings="warnings" />
</template>
