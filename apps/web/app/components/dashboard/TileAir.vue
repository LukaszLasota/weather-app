<script setup lang="ts">
import type { SavedPlace } from '@weatherhub/shared'
import { useAir } from '~/composables/useAir'
import { useTimed } from '~/composables/useTicks'
import { BAND_CLASS, POLISH_INDEX, POLLUTANTS, airBand } from '~/utils/air'

// The air at the place: the European index and dust; in the wide tile the
// other pollutants and the nearest station in Poland too.
const { place, wide } = defineProps<{ place: SavedPlace; wide: boolean }>()
const { t } = useI18n()
const f = useFormat()
const { air, status, stale, failure, retry } = useAir(() => place)

const HOUR = 3_600_000
const model = computed(() => air.value?.model ?? null)
const band = computed(() => {
  const index = model.value?.europeanAqi
  return typeof index === 'number' ? airBand(index) : null
})
/** How old they are when there are no newer ones: the answer does not say what time it is there. */
const old = useTimed((now) => {
  if (!stale.value) return null
  const hours = model.value ? Math.floor((now.getTime() - Date.parse(model.value.time)) / HOUR) : 0
  if (hours < 1) return t('air.stale')
  const age = new Intl.RelativeTimeFormat(f.tag.value).format(-hours, 'hour')
  return t('dashboard.oldAge', { age })
})
const pollutants = computed(() => (wide ? POLLUTANTS : POLLUTANTS.slice(0, 2)))
const station = useTimed(() => {
  const nearest = wide ? air.value?.station : null
  if (!nearest?.reading) return null
  return {
    ...POLISH_INDEX[nearest.reading.index]!,
    name: nearest.name,
    away: t('air.station.away', { distance: f.distance(nearest.distanceKm) }),
    time: f.polishMoment(nearest.reading.measuredAt)
  }
})
</script>

<template>
  <TileState :status="status" :failure="failure" @retry="retry()">
    <template #loading>
      <UiSkeleton class="h-15 w-40" />
      <UiSkeleton class="w-full" :class="wide ? 'h-26' : 'h-11'" />
    </template>
    <div class="flex flex-wrap gap-x-8 gap-y-3">
      <div class="flex grow basis-52 flex-col gap-2.5">
        <template v-if="model">
          <p class="flex flex-col items-start gap-1">
            <UiBadge v-if="band" tone="none" :class="BAND_CLASS[band]">
              {{ t(`air.european.${band}`) }}
            </UiBadge>
            <span class="text-sm text-muted">
              {{ t('air.index', { value: f.whole(model.europeanAqi) }) }}
            </span>
          </p>
          <dl class="grid grid-cols-2 gap-x-4 gap-y-2 @max-details:grid-cols-1">
            <div v-for="key in pollutants" :key="key" class="flex flex-col justify-between">
              <dt class="text-caption text-muted">{{ t(`air.pollutant.${key}`) }}</dt>
              <dd class="font-semibold">{{ f.concentration(model[key]) }}</dd>
            </div>
          </dl>
        </template>
        <p v-else class="text-sm">{{ t('air.noModel') }}</p>
      </div>
      <div v-if="station" class="flex grow basis-52 flex-col items-start gap-1.5">
        <h3 class="text-sm font-semibold">{{ t('air.station.title') }}</h3>
        <UiBadge tone="none" :class="station.color">{{ t(`air.polish.${station.word}`) }}</UiBadge>
        <p class="text-sm">
          <span lang="pl">{{ station.name }}</span>, {{ station.away }}
        </p>
        <p class="text-sm text-muted">{{ t('air.station.measured', { time: station.time }) }}</p>
      </div>
    </div>
    <p v-if="old" class="mt-auto text-caption text-muted">{{ old }}</p>
  </TileState>
</template>
