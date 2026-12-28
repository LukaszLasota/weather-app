<script setup lang="ts">
import { usePlaceName } from '~/composables/usePlaceName'
import { useDashboardStore } from '~/stores/dashboard'
import { usePlacesStore } from '~/stores/places'
import { asSavedPlace, starterTiles } from '~/utils/dashboard'

// No tiles yet: what a dashboard is for, a ready one to begin with, for the
// first saved place or the one viewed last, and the way to make one tile by
// tile.
const { ready } = defineProps<{
  /** The stored places have been read. Before that, the buttons' room is held. */
  ready: boolean
}>()
const emit = defineEmits<{ done: [count: number]; add: [] }>()
const { t } = useI18n()
const localePath = useLocalePath()
const places = usePlacesStore()
const dashboard = useDashboardStore()
const titleId = useId()

const place = computed(
  () => places.places[0] ?? (places.lastPlace ? asSavedPlace(places.lastPlace) : null)
)
const name = usePlaceName(() => place.value)
const tiles = computed(() => (place.value ? starterTiles(place.value) : []))
const note = computed(() => {
  if (!place.value) return t('dashboard.start.noPlace')
  const abroad = !tiles.value.some(({ kind }) => kind === 'warnings')
  return t(abroad ? 'dashboard.start.noteAbroad' : 'dashboard.start.note')
})

function start() {
  dashboard.begin(tiles.value)
  emit('done', dashboard.tiles?.length ?? 0)
}
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-col items-start gap-4 rounded-2xl border border-border bg-surface p-5 sm:p-8"
  >
    <h2 :id="titleId" class="font-display text-section font-bold">
      {{ t('dashboard.start.title') }}
    </h2>
    <p class="max-w-150">{{ t('dashboard.start.text') }}</p>
    <template v-if="ready">
      <div class="flex flex-wrap gap-3">
        <UiButton v-if="place" variant="primary" class="text-left" @click="start">
          {{ t('dashboard.start.ready', { place: name }) }}
        </UiButton>
        <UiButton
          :variant="place ? 'secondary' : 'primary'"
          aria-haspopup="dialog"
          @click="emit('add')"
        >
          {{ t('dashboard.start.first') }}
        </UiButton>
        <NuxtLink
          v-if="!place"
          :to="localePath('/')"
          class="inline-flex min-h-11 items-center rounded-lg border border-border px-4 py-2 font-semibold no-underline hover:bg-accent-soft"
        >
          {{ t('dashboard.start.search') }}
        </NuxtLink>
      </div>
      <p class="max-w-150 text-sm text-muted">{{ note }}</p>
    </template>
    <template v-else>
      <UiSkeleton class="h-11 w-64" />
      <UiSkeleton class="h-10 w-full max-w-150 text-sm" />
    </template>
  </section>
</template>
