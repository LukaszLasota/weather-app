<script setup lang="ts">
import type { PlaceWarnings } from '~/composables/usePlaceWarnings'
import { useWarningTimes } from '~/composables/useWarningTimes'
import { LEVEL_CLASS, isCityCounty, warningsNotes } from '~/utils/warnings'

// IMGW's weather warnings for the place's county, at the top of its page: a
// line each, with the description inside. In Poland the section is always
// there, saying also that there are none or that they could not be checked,
// so the page does not jump when the answer comes: every state is as high as
// a closed warning (min-h-warning, main.css). Elsewhere it is absent.
const { state, nested = false } = defineProps<{
  state: PlaceWarnings
  /** Part of something that says already what this is: no title of its own. */
  nested?: boolean
}>()
const { t } = useI18n()
const f = useFormat()
const { moment, hours } = useWarningTimes()
const titleId = useId()

const IMGW_WARNINGS = 'https://meteo.imgw.pl/'

const notes = computed(() => warningsNotes(state))
const area = computed(() => {
  const { county } = state
  if (!county) return ''
  return t(isCityCounty(county) ? 'warnings.city' : 'warnings.county', { name: county.name })
})
</script>

<template>
  <component
    :is="nested ? 'div' : 'section'"
    v-if="state.status !== 'off'"
    :aria-labelledby="nested ? undefined : titleId"
    class="flex flex-col gap-2"
  >
    <h2 v-if="!nested" :id="titleId" class="sr-only">{{ t('warnings.title') }}</h2>
    <div v-if="state.status === 'loading'" class="flex min-h-warning items-center">
      <UiSkeleton class="h-lh w-72 max-w-full text-sm" />
    </div>
    <template v-else>
      <WarningDetails
        v-for="warning in state.warnings"
        :key="warning.id"
        :class="LEVEL_CLASS[warning.level]"
      >
        <WarningName :level="warning.level" :event="warning.event" class="font-semibold" />
        <span>{{ hours(warning, state.now) }}</span>
        <template #more>
          <p lang="pl">{{ warning.text }}</p>
          <p v-if="warning.comment" lang="pl">{{ warning.comment }}</p>
          <p class="text-sm">
            {{ area }}
            <template v-if="warning.probability !== null">
              · {{ t('warnings.probability', { value: f.percent(warning.probability) }) }}
            </template>
            · {{ t('warnings.published', { time: moment(warning.publishedAt) }) }}
          </p>
          <p class="text-sm">{{ t('warnings.credit') }}</p>
        </template>
      </WarningDetails>
      <div v-if="notes.doubt" class="flex min-h-warning items-center text-sm">
        <p>
          {{ t(`warnings.${notes.doubt}`) }}
          <a :href="IMGW_WARNINGS" class="underline underline-offset-2">{{
            t('warnings.failedLink')
          }}</a>
        </p>
      </div>
      <p v-if="notes.old" class="text-sm text-muted">
        {{ t('warnings.stale', { time: moment(state.staleSince!) }) }}
      </p>
      <p v-if="notes.none" class="flex min-h-warning items-center text-sm text-muted">
        {{
          state.staleSince
            ? t('warnings.noneAsOf', { area, time: moment(state.staleSince) })
            : t('warnings.none', { area })
        }}
      </p>
    </template>
  </component>
</template>
