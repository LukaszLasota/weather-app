<script setup lang="ts">
import { useHydrated } from '~/composables/useHydrated'
import { usePlacesStore } from '~/stores/places'

const { t } = useI18n()
// Created first, so the stored places are read before `hydrated` turns true.
usePlacesStore()
const hydrated = useHydrated()
const search = useTemplateRef('search')

/** "Add a place" means finding one first: to the search box. */
function focusSearch() {
  search.value?.querySelector('input')?.focus()
}
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex flex-col gap-1">
      <h1 class="font-display text-3xl leading-tight font-bold">{{ t('home.title') }}</h1>
      <p class="text-muted">{{ t('home.tagline') }}</p>
    </div>
    <div
      ref="search"
      role="search"
      class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start"
    >
      <PlaceSearch />
      <MyLocationButton />
    </div>
    <!-- Holds the card's room until the stored places are read (main.css). -->
    <div :class="{ reserve: !hydrated }" class="now-slot">
      <!-- Renders nothing until the stored places are read, after hydration. -->
      <NowCard />
    </div>
    <SavedPlaces @add="focusSearch" />
  </div>
</template>
