<script setup lang="ts">
import { type HydroWarning, VOIVODESHIPS } from '@weatherhub/shared'
import type { RiverWarnings } from '~/composables/usePlaceWarnings'
import { useWarningTimes } from '~/composables/useWarningTimes'
import { LEVEL_CLASS, warningsNotes } from '~/utils/warnings'

// IMGW's warnings about rivers in a voivodeship, on a place's river card, or
// in the whole country, on the map.
// IMGW issues them for catchments, so each names its own; droughts, which
// last for months and come one for each catchment, share a line.
const { state, heading = 'h3' } = defineProps<{
  state: RiverWarnings
  /** `h2` where it is a section of the page, not a part of a card. */
  heading?: 'h2' | 'h3'
}>()
const { t, locale } = useI18n()
const { moment, hours } = useWarningTimes()

const voivodeship = computed(() =>
  state.voivodeship ? VOIVODESHIPS[state.voivodeship][locale.value === 'pl' ? 'pl' : 'en'] : ''
)
const notes = computed(() => warningsNotes(state))
const none = computed(() => {
  const where = voivodeship.value ? 'none' : 'noneAnywhere'
  return state.staleSince
    ? t(`river.warnings.${where}AsOf`, {
        name: voivodeship.value,
        time: moment(state.staleSince)
      })
    : t(`river.warnings.${where}`, { name: voivodeship.value })
})
/** The warning's catchments in the voivodeship, or all of them, each once. */
const catchments = (warning: HydroWarning) =>
  [
    ...new Set(
      warning.areas
        .filter(({ voivodeship: code }) => !state.voivodeship || code === state.voivodeship)
        .map((area) => area.description)
    )
  ].join('; ')

const rows = computed(() => {
  const droughts = state.warnings.filter(({ level }) => level === null)
  return [
    ...state.warnings.filter(({ level }) => level !== null).map((warning) => [warning]),
    ...(droughts.length > 0 ? [droughts] : [])
  ].map((warnings) => ({
    first: warnings[0]!,
    warnings,
    // The same remark comes with every drought.
    comments: [...new Set(warnings.map(({ comment }) => comment).filter((c) => c !== null))]
  }))
})
</script>

<template>
  <div class="flex flex-col gap-2" :class="{ 'border-t border-border pt-3': heading === 'h3' }">
    <component
      :is="heading"
      :class="heading === 'h2' ? 'font-display text-lg font-bold' : 'text-sm font-semibold'"
    >
      {{ t('river.warnings.title') }}
    </component>
    <UiSkeleton v-if="state.status === 'loading'" class="h-lh w-48 text-sm" />
    <template v-else>
      <WarningDetails
        v-for="{ first, warnings, comments } in rows"
        :key="first.id"
        :class="first.level ? LEVEL_CLASS[first.level] : 'border-border'"
      >
        <WarningName :level="first.level" :event="first.event" class="font-semibold" />
        <template v-if="warnings.length === 1">
          <span>{{ hours(first, state.now) }}</span>
          <span lang="pl" class="w-full text-sm">{{ catchments(first) }}</span>
        </template>
        <span v-else>{{ t('river.warnings.areas', { count: warnings.length }) }}</span>
        <template #more>
          <div v-for="warning in warnings" :key="warning.id" class="flex flex-col gap-1">
            <p v-if="warnings.length > 1" class="font-semibold">
              <span lang="pl">{{ catchments(warning) }}</span>, {{ hours(warning, state.now) }}
            </p>
            <p lang="pl">{{ warning.text }}</p>
            <p class="text-sm">
              {{ t('warnings.published', { time: moment(warning.publishedAt) }) }}
            </p>
          </div>
          <p v-for="comment in comments" :key="comment" lang="pl" class="text-sm">{{ comment }}</p>
        </template>
      </WarningDetails>
      <p v-if="notes.doubt" class="text-sm">{{ t(`river.warnings.${notes.doubt}`) }}</p>
      <p v-if="notes.old" class="text-sm text-muted">
        {{ t('warnings.stale', { time: moment(state.staleSince!) }) }}
      </p>
      <p v-if="notes.none" class="text-sm text-muted">
        {{ none }}
      </p>
    </template>
  </div>
</template>
