<script setup lang="ts">
import { type SavedPlace, VOIVODESHIPS } from '@weatherhub/shared'
import { useNearestGauge } from '~/composables/useNearestGauge'
import type { RiverWarnings } from '~/composables/usePlaceWarnings'
import { useTimed } from '~/composables/useTicks'
import { useWarningTimes } from '~/composables/useWarningTimes'
import { LEVEL_CLASS, warningsNotes } from '~/utils/warnings'

// The river gauge nearest to the place; in the wide tile its levels and
// IMGW's warnings about rivers too, which the board asks for.
const { place, wide, warnings } = defineProps<{
  place: SavedPlace
  wide: boolean
  warnings: RiverWarnings
}>()
const { t, locale } = useI18n()
const f = useFormat()
const { hours } = useWarningTimes()
const { gauge, status, stale, failure, retry } = useNearestGauge(() => place)

const reading = computed(() => gauge.value?.reading ?? null)
const measured = useTimed(() => (reading.value ? f.polishMoment(reading.value.measuredAt) : null))
const none = computed(() => {
  if (status.value === 'off') return t('dashboard.none.river')
  return status.value === 'ready' && !gauge.value ? t('river.none') : null
})
/** The most serious warning, or what is known of there being none. */
const warned = computed(() => {
  if (!wide || warnings.status === 'off' || warnings.status === 'loading') return null
  const first = warnings.warnings[0] ?? null
  const { doubt } = warningsNotes(warnings)
  const area = warnings.voivodeship && VOIVODESHIPS[warnings.voivodeship]
  const name = area ? area[locale.value === 'pl' ? 'pl' : 'en'] : ''
  return {
    first,
    more: Math.max(0, warnings.warnings.length - 1),
    note: doubt ? t(`river.warnings.${doubt}`) : first ? null : t('river.warnings.none', { name })
  }
})
</script>

<template>
  <TileState
    :status="status"
    :failure="failure"
    :none="none"
    :old="stale ? measured : null"
    @retry="retry()"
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
        <template v-if="warned">
          <div
            v-if="warned.first"
            class="flex flex-col gap-1 rounded-lg border px-3 py-2"
            :class="warned.first.level ? LEVEL_CLASS[warned.first.level] : 'border-border'"
          >
            <WarningName
              :level="warned.first.level"
              :event="warned.first.event"
              class="font-semibold"
            />
            <span>{{ hours(warned.first, warnings.now) }}</span>
          </div>
          <p v-if="warned.more > 0">{{ t('dashboard.warnings.more', { count: warned.more }) }}</p>
          <p v-if="warned.note" class="text-muted">{{ warned.note }}</p>
        </template>
        <p v-if="measured && !stale" class="text-muted">
          {{ t('river.measured', { time: measured }) }}
        </p>
      </div>
    </div>
  </TileState>
</template>
