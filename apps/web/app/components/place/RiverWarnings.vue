<script setup lang="ts">
import { type HydroWarning, VOIVODESHIPS } from '@weatherhub/shared'
import type { RiverWarnings } from '~/composables/usePlaceWarnings'
import { LEVEL_CLASS, isInForce, polishOffsetSeconds, warningsNotes } from '~/utils/warnings'

// IMGW's warnings about rivers in the place's voivodeship, on the river card.
// IMGW issues them for catchments, so each names its own; droughts, which
// last for months and come one for each catchment, share a line.
const { state } = defineProps<{ state: RiverWarnings }>()
const { t, locale } = useI18n()
const f = useFormat()

const notes = computed(() => warningsNotes(state))
const voivodeship = computed(() =>
  state.voivodeship ? VOIVODESHIPS[state.voivodeship][locale.value === 'pl' ? 'pl' : 'en'] : ''
)
const moment = (iso: string) => f.placeMoment(iso, polishOffsetSeconds(iso))

function hours(warning: HydroWarning): string {
  const from = isInForce(warning, state.now) ? null : moment(warning.from)
  if (warning.to === null) {
    return from ? t('warnings.fromUntilNotice', { from }) : t('warnings.untilNotice')
  }
  const to = moment(warning.to)
  return from ? t('warnings.fromTo', { from, to }) : t('warnings.until', { to })
}

/** The warning's catchments in this voivodeship, each once. */
const catchments = (warning: HydroWarning) =>
  [
    ...new Set(
      warning.areas
        .filter((area) => area.voivodeship === state.voivodeship)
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
  <div class="flex flex-col gap-2 border-t border-border pt-3">
    <h3 class="text-sm font-semibold">{{ t('river.warnings.title') }}</h3>
    <UiSkeleton v-if="state.status === 'loading'" class="h-lh w-48 text-sm" />
    <template v-else>
      <WarningDetails
        v-for="{ first, warnings, comments } in rows"
        :key="first.id"
        :class="first.level ? LEVEL_CLASS[first.level] : 'border-border'"
      >
        <WarningName :level="first.level" :event="first.event" class="font-semibold" />
        <template v-if="warnings.length === 1">
          <span>{{ hours(first) }}</span>
          <span lang="pl" class="w-full text-sm">{{ catchments(first) }}</span>
        </template>
        <span v-else>{{ t('river.warnings.areas', { count: warnings.length }) }}</span>
        <template #more>
          <div v-for="warning in warnings" :key="warning.id" class="flex flex-col gap-1">
            <p v-if="warnings.length > 1" class="font-semibold">
              <span lang="pl">{{ catchments(warning) }}</span>, {{ hours(warning) }}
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
        {{
          state.staleSince
            ? t('river.warnings.noneAsOf', { name: voivodeship, time: moment(state.staleSince) })
            : t('river.warnings.none', { name: voivodeship })
        }}
      </p>
    </template>
  </div>
</template>
