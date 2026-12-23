<script setup lang="ts">
import {
  type MeteoWarning,
  VOIVODESHIPS,
  type VoivodeshipCode,
  voivodeshipOf
} from '@weatherhub/shared'
import type { KnownWarnings } from '~/composables/useWarnings'
import { useWarningTimes } from '~/composables/useWarningTimes'
import { LEVEL_CLASS, warningsNotes } from '~/utils/warnings'

// Every weather warning of IMGW's as text, each with the counties it is for:
// what the colours of the map say, and more.
const { state, names } = defineProps<{
  state: KnownWarnings<MeteoWarning>
  /** The counties' names by their codes; empty until the borders come. */
  names: ReadonlyMap<string, string>
}>()
const { t, locale } = useI18n()
const f = useFormat()
const { moment, hours } = useWarningTimes()
const titleId = useId()
const notes = computed(() => warningsNotes(state))

/** The warning's counties by voivodeship, both by name. */
function areasOf(warning: MeteoWarning) {
  const byVoivodeship = new Map<VoivodeshipCode, string[]>()
  for (const county of warning.counties) {
    const code = voivodeshipOf(county)
    if (code) byVoivodeship.set(code, [...(byVoivodeship.get(code) ?? []), county])
  }
  const compare = new Intl.Collator('pl').compare
  return [...byVoivodeship]
    .map(([code, counties]) => ({
      code,
      name: VOIVODESHIPS[code][locale.value === 'pl' ? 'pl' : 'en'],
      count: counties.length,
      counties: counties
        .flatMap((county) => names.get(county) ?? [])
        .sort(compare)
        .join(', ')
    }))
    .sort((a, b) => a.name.localeCompare(b.name, f.tag.value))
}
</script>

<template>
  <section :aria-labelledby="titleId" class="flex flex-col gap-2">
    <h2 :id="titleId" class="font-display text-lg font-bold">{{ t('warnings.title') }}</h2>
    <UiSkeleton v-if="state.status === 'loading'" class="h-warning w-full" />
    <template v-else>
      <WarningDetails
        v-for="warning in state.warnings"
        :key="warning.id"
        :class="LEVEL_CLASS[warning.level]"
      >
        <WarningName :level="warning.level" :event="warning.event" class="font-semibold" />
        <span>{{ hours(warning, state.now) }}</span>
        <span class="w-full text-sm">
          {{ t('map.warnings.counties', { count: warning.counties.length }) }}
        </span>
        <template #more>
          <p lang="pl">{{ warning.text }}</p>
          <p v-if="warning.comment" lang="pl">{{ warning.comment }}</p>
          <ul class="flex flex-col gap-1 text-sm">
            <li v-for="{ code, name, count, counties } in areasOf(warning)" :key="code">
              <span class="font-semibold">{{ name }} ({{ count }})</span
              ><template v-if="counties"
                >: <span lang="pl">{{ counties }}</span></template
              >
            </li>
          </ul>
          <p class="text-sm">
            <template v-if="warning.probability !== null">
              {{ t('warnings.probability', { value: f.percent(warning.probability) }) }} ·
            </template>
            {{ t('warnings.published', { time: moment(warning.publishedAt) }) }}
          </p>
        </template>
      </WarningDetails>
      <p v-if="notes.doubt" class="text-sm">{{ t(`warnings.${notes.doubt}`) }}</p>
      <p v-if="notes.old" class="text-sm text-muted">
        {{ t('warnings.stale', { time: moment(state.staleSince!) }) }}
      </p>
      <p v-if="notes.none" class="text-sm text-muted">
        {{
          state.staleSince
            ? t('map.warnings.noneAsOf', { time: moment(state.staleSince) })
            : t('map.warnings.none')
        }}
      </p>
    </template>
  </section>
</template>
