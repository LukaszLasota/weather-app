<script setup lang="ts">
import type { MeteoWarning } from '@weatherhub/shared'
import type { PlaceWarnings } from '~/composables/usePlaceWarnings'
import { LEVEL_CLASS, isCityCounty, isInForce, polishOffsetSeconds } from '~/utils/warnings'

// IMGW's weather warnings for the place's county, at the top of its page: a
// line each, with the description inside. In Poland the section is always
// there, saying also that there are none or that they could not be checked,
// so the page does not jump when the answer comes: every state is as high as
// a closed warning (min-h-warning, main.css). Elsewhere it is absent.
const { state } = defineProps<{ state: PlaceWarnings }>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()

const IMGW_WARNINGS = 'https://meteo.imgw.pl/'

const area = computed(() => {
  const { county } = state
  if (!county) return ''
  return t(isCityCounty(county) ? 'warnings.city' : 'warnings.county', { name: county.name })
})

/** Poland's time, as the warned place is in Poland; the day too when it is not today. */
const moment = (iso: string) => f.placeMoment(iso, polishOffsetSeconds(iso))

const hours = (warning: MeteoWarning) =>
  isInForce(warning, state.now)
    ? t('warnings.until', { to: moment(warning.to) })
    : t('warnings.fromTo', { from: moment(warning.from), to: moment(warning.to) })
</script>

<template>
  <section v-if="state.status !== 'off'" :aria-labelledby="titleId" class="flex flex-col gap-2">
    <h2 :id="titleId" class="sr-only">{{ t('warnings.title') }}</h2>
    <div v-if="state.status === 'loading'" class="flex min-h-warning items-center">
      <UiSkeleton class="h-lh w-72 max-w-full text-sm" />
    </div>
    <template v-else>
      <details
        v-for="warning in state.warnings"
        :key="warning.id"
        class="group rounded-lg border"
        :class="LEVEL_CLASS[warning.level]"
      >
        <summary
          class="-my-px flex min-h-warning cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden"
        >
          <WarningIcon />
          <span class="flex min-w-0 grow flex-wrap gap-x-2">
            <WarningName :level="warning.level" :event="warning.event" class="font-semibold" />
            <span>{{ hours(warning) }}</span>
          </span>
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            class="shrink-0 group-open:rotate-180"
          >
            <path
              d="m5 9 7 7 7-7"
              stroke="currentColor"
              stroke-width="2.5"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </summary>
        <div class="flex max-w-reading flex-col gap-2 px-4 pb-4">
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
        </div>
      </details>
      <div v-if="state.status === 'error'" class="flex min-h-warning items-center text-sm">
        <p>
          {{ t('warnings.failed') }}
          <a :href="IMGW_WARNINGS" class="underline underline-offset-2">{{
            t('warnings.failedLink')
          }}</a>
        </p>
      </div>
      <p v-else-if="state.staleSince && state.warnings.length > 0" class="text-sm text-muted">
        {{ t('warnings.stale', { time: moment(state.staleSince) }) }}
      </p>
      <p
        v-else-if="state.warnings.length === 0"
        class="flex min-h-warning items-center text-sm text-muted"
      >
        {{
          state.staleSince
            ? t('warnings.noneAsOf', { area, time: moment(state.staleSince) })
            : t('warnings.none', { area })
        }}
      </p>
    </template>
  </section>
</template>
