<script setup lang="ts">
import type { PlaceWarnings } from '~/composables/usePlaceWarnings'
import { useWarningTimes } from '~/composables/useWarningTimes'
import { LEVEL_CLASS, isCityCounty, warningsNotes } from '~/utils/warnings'

// IMGW's weather warnings for the place's county. The board asks for them,
// once for all its tiles. That none could be checked is never "none".
const { state, wide } = defineProps<{ state: PlaceWarnings; wide: boolean }>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n()
const { moment, hours } = useWarningTimes()

/** The most serious ones; the place's page has them all. */
const SHOWN = 2

const notes = computed(() => warningsNotes(state))
const shown = computed(() => state.warnings.slice(0, SHOWN))
const more = computed(() => state.warnings.length - shown.value.length)
const area = computed(() => {
  const { county } = state
  if (!county) return ''
  return t(isCityCounty(county) ? 'warnings.city' : 'warnings.county', { name: county.name })
})
/** There are none, by an old list: that sentence names the time and the area itself. */
const noneAsOf = computed(() =>
  notes.value.none && state.staleSince
    ? t('warnings.noneAsOf', { area: area.value, time: moment(state.staleSince) })
    : null
)
/** One in force is shown even when newer ones could not be had. */
const status = computed(() =>
  state.status === 'error' && state.warnings.length > 0 ? 'ready' : state.status
)
</script>

<template>
  <TileState
    :status="status"
    :message="t('warnings.failed')"
    :none="state.status === 'off' ? t('dashboard.none.warnings') : null"
    @retry="emit('retry')"
  >
    <template #loading>
      <UiSkeleton class="h-19 w-full" />
      <UiSkeleton class="h-lh w-32 text-sm" />
    </template>
    <div
      v-for="(warning, i) in shown"
      :key="warning.id"
      class="flex flex-col gap-1 rounded-lg border px-3 py-2"
      :class="LEVEL_CLASS[warning.level]"
    >
      <WarningName :level="warning.level" :event="warning.event" class="font-semibold" />
      <span class="text-sm">{{ hours(warning, state.now) }}</span>
      <p v-if="wide && i === 0" lang="pl" class="text-sm">{{ warning.text }}</p>
    </div>
    <p v-if="more > 0" class="text-sm">{{ t('dashboard.warnings.more', { count: more }) }}</p>
    <p v-if="notes.none" class="flex items-start gap-2">
      <svg
        width="22"
        height="22"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        class="mt-px shrink-0 text-muted"
      >
        <path
          d="M5 12.5 10 17.5 19 7"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
      {{ noneAsOf ?? t('dashboard.warnings.none') }}
    </p>
    <p v-if="area && !noneAsOf" class="text-sm text-muted">{{ area }}</p>
    <p v-if="notes.doubt" class="text-sm">{{ t(`warnings.${notes.doubt}`) }}</p>
    <p v-if="notes.old" class="mt-auto text-caption text-muted">
      {{ t('dashboard.old', { time: moment(state.staleSince!) }) }}
    </p>
  </TileState>
</template>
