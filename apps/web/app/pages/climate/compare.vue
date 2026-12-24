<script setup lang="ts">
import { ARCHIVE_FROM } from '@weatherhub/shared'
import { useClimateArchive } from '~/composables/useClimateArchive'
import { useWaitingArchives } from '~/composables/useWaitingArchives'
import { cityOf, parsePair } from '~/utils/climate-compare'
import { failureText } from '~/utils/failure-text'

// The climate of two cities of the map since 1940, side by side. The address
// says which: /<locale>/climate/compare?a=756135&b=3094802.
const { t, locale } = useI18n()
const route = useRoute()

/** The prerendered page knows nothing of the address but its path. */
const hydrated = useHydrated()
const pair = computed(() =>
  hydrated.value ? parsePair(route.query.a, route.query.b) : parsePair(null, null)
)
const pick = (change: Partial<typeof pair.value>) =>
  void navigateTo(
    { query: { ...route.query, ...pair.value, ...change }, hash: route.hash },
    { replace: true }
  )
const a = computed({ get: () => pair.value.a, set: (id) => pick({ a: id }) })
const b = computed({ get: () => pair.value.b, set: (id) => pick({ b: id }) })
const nameOf = (id: number) => cityOf(id).name[locale.value === 'pl' ? 'pl' : 'en']
const names = computed(() => ({ a: nameOf(a.value), b: nameOf(b.value) }))

const waiting = useWaitingArchives()
// Not before the address is read, or a link to two other cities would ask for four.
const first = useClimateArchive(() => (hydrated.value ? a.value : null))
const second = useClimateArchive(() => (hydrated.value ? b.value : null))
const ready = computed(() => {
  const [one, other] = [first.archive.value, second.archive.value]
  return one?.status === 'ready' && other?.status === 'ready' ? { a: one, b: other } : null
})
const pending = computed(() =>
  [
    { city: names.value.a, archive: first.archive.value },
    { city: names.value.b, archive: second.archive.value }
  ].flatMap(({ city, archive }) =>
    archive?.status === 'pending' ? [{ city, years: archive.years, of: archive.of }] : []
  )
)
const failed = computed(() => [first, second].filter(({ status }) => status.value === 'error'))
const results = useTemplateRef<HTMLElement>('results')
function onRetry() {
  for (const { retry } of failed.value) retry()
  // The button goes away with the message: focus stays here, after the choice of cities.
  results.value?.focus({ preventScroll: true })
}
const loading = computed(() => [first, second].some(({ status }) => status.value === 'loading'))

// The prerendered page, which is also what a preview of a link reads, names no cities.
const title = computed(() =>
  hydrated.value ? t('climate.compare.pageTitle', names.value) : t('climate.compare.title')
)
useHead({ title: () => `${title.value} · WeatherHub` })
</script>

<template>
  <div class="flex flex-col gap-6">
    <p role="status" class="sr-only">
      {{ loading ? t('climate.loading') : ready ? t('climate.compare.loaded', names) : '' }}
    </p>
    <p class="text-sm">
      <NuxtLinkLocale to="/climate" class="font-semibold text-accent no-underline">
        <span aria-hidden="true">← </span>{{ t('climate.title') }}
      </NuxtLinkLocale>
    </p>
    <div class="flex flex-col gap-1.5">
      <h1 class="font-display text-title font-bold sm:text-title-lg">
        {{ t('climate.compare.title') }}
      </h1>
      <p class="text-muted">{{ t('climate.compare.intro', { from: ARCHIVE_FROM }) }}</p>
    </div>
    <div class="grid max-w-2xl grid-cards gap-4">
      <ClimateCitySelect
        v-model="a"
        :label="t('climate.compare.first')"
        :other="b"
        :waiting="waiting"
      />
      <ClimateCitySelect
        v-model="b"
        :label="t('climate.compare.second')"
        :other="a"
        :waiting="waiting"
      />
    </div>
    <div ref="results" tabindex="-1" class="focus:outline-none">
      <UiAlert v-if="failed.length" tone="error" class="flex flex-col items-start gap-3">
        <template #title>{{ t('climate.archive.errorTitle') }}</template>
        <p>{{ failureText(failed[0]!.failure.value, t) }}</p>
        <UiButton variant="primary" @click="onRetry">
          {{ t('climate.state.retry') }}
        </UiButton>
      </UiAlert>
      <UiAlert v-else-if="pending.length" urgent>
        <template #title>{{ t('climate.compare.pendingTitle') }}</template>
        <p v-for="city in pending" :key="city.city">
          {{ t('climate.compare.pending', { ...city }) }}
        </p>
      </UiAlert>
      <ClimateCompare v-else-if="ready" :a="ready.a" :b="ready.b" :names="names" />
      <div v-else class="flex flex-col gap-6" aria-hidden="true">
        <UiSkeleton class="h-33 w-full sm:h-29 md:h-23 xl:h-17" />
        <UiSkeleton class="h-108 w-full" />
        <UiSkeleton class="h-96 w-full" />
      </div>
    </div>
  </div>
</template>
