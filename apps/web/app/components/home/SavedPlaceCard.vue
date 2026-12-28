<script setup lang="ts">
import type { MeteoWarning, SavedPlace } from '@weatherhub/shared'
import { useForecast } from '~/composables/useForecast'
import { usePlaceName } from '~/composables/usePlaceName'
import { failureText } from '~/utils/failure-text'
import { placePath } from '~/utils/place-path'
import { placeSlug } from '~/utils/place-slug'
import { LEVEL_CLASS } from '~/utils/warnings'
import { weatherKind } from '~/utils/weather-code'

// One saved place: its current weather as a link to its page, and a button
// to remove it. Each card loads on its own, so one failure stays in its card.
const { place, warning = null } = defineProps<{
  place: SavedPlace
  /** The most serious warning for the place, if any. */
  warning?: MeteoWarning | null
}>()
const emit = defineEmits<{ remove: [name: string] }>()
const { t, locale } = useI18n()
const f = useFormat()

const { forecast, status, stale, failure, retry } = useForecast(() => place)
// The forecast goes first: a missing name waits for it (none after a failure).
const name = usePlaceName(
  () => place,
  () => status.value === 'ready'
)

const current = computed(() => forecast.value?.current ?? null)
const kind = computed(() => weatherKind(current.value?.weatherCode ?? null, current.value?.isDay))
const summary = computed(() =>
  current.value
    ? t('home.places.summary', {
        weather: t(`weather.${kind.value}`),
        wind: f.wind(current.value.windSpeed)
      })
    : ''
)
/** The time of the data, when newer ones could not be had. */
const old = computed(() => {
  if (!stale.value || !forecast.value) return null
  const { meta, location } = forecast.value
  return f.placeMoment(meta.currentFetchedAt, location.utcOffsetSeconds)
})
const to = computed(() => placePath(locale.value, placeSlug({ id: place.id, name: name.value })))
</script>

<template>
  <li class="relative flex flex-col rounded-tile border border-border bg-surface">
    <NuxtLink
      :to="to"
      class="flex min-h-30 flex-col gap-1 py-4 pr-14 pl-4 text-text no-underline hover:bg-accent-soft/40"
    >
      <span class="font-semibold break-words">{{ name }}</span>
      <template v-if="status === 'ready' && current">
        <span class="flex items-center gap-2.5">
          <WeatherIcon :kind="kind" :size="28" />
          <span class="font-display text-display-sm leading-tight font-bold">
            {{ f.temperature(current.temperature) }}
          </span>
        </span>
        <span class="text-sm text-muted">{{ summary }}</span>
        <span v-if="old" class="text-caption text-muted">
          {{ t('dashboard.asOf', { time: old }) }}
        </span>
      </template>
      <template v-else-if="status === 'loading'">
        <span class="sr-only">{{ t('home.places.loading') }}</span>
        <UiSkeleton class="h-lh w-28 font-display text-display-sm leading-tight" />
        <UiSkeleton class="h-lh w-40 text-sm" />
      </template>
      <!-- Without waiting for the forecast, which may fail. -->
      <span
        v-if="warning"
        class="mt-1 inline-flex items-start gap-1.5 self-start rounded-lg border px-2 py-1 text-sm font-semibold"
        :class="LEVEL_CLASS[warning.level]"
      >
        <WarningIcon :size="18" class="mt-px" />
        <WarningName :level="warning.level" :event="warning.event" />
      </span>
    </NuxtLink>
    <!-- Outside the link: a button may not sit inside one. -->
    <div v-if="status === 'error'" class="flex flex-col items-start gap-2 px-4 pb-4 text-sm">
      <p>{{ failureText(failure, t) }}</p>
      <UiButton @click="retry()">{{ t('place.error.retry') }}</UiButton>
    </div>
    <button
      type="button"
      :aria-label="t('home.places.remove', { place: name })"
      class="absolute top-1.5 right-1.5 inline-flex size-11 items-center justify-center rounded-lg text-muted hover:bg-accent-soft hover:text-text"
      @click="emit('remove', name)"
    >
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          d="M6 6l12 12M18 6 6 18"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
        />
      </svg>
    </button>
  </li>
</template>
