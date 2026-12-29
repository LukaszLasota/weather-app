<script setup lang="ts">
import { usePlaceName } from '~/composables/usePlaceName'
import { usePlacesStore } from '~/stores/places'
import { placePath, plannerPath } from '~/utils/place-path'

// "Planner" before any place has been viewed (or to pick another): search,
// and a link to the place viewed last when there is one.
const { t, locale } = useI18n()
const places = usePlacesStore()

// By the name it has here: a link is not worth a request for another.
const name = usePlaceName(
  () => places.lastPlace,
  () => false
)
const to = computed(() =>
  places.lastPlace ? plannerPath(placePath(locale.value, places.lastPlace.slug)) : null
)

useHead({ title: () => `${t('planner.title')} · WeatherHub` })
</script>

<template>
  <div class="flex max-w-2xl flex-col gap-4">
    <h1 class="font-display text-title font-bold sm:text-title-lg">
      {{ t('planner.title') }}
    </h1>
    <p>{{ t('planner.empty.text') }}</p>
    <PlaceSearch target="planner" />
    <NuxtLink
      v-if="to"
      :to="to"
      class="inline-flex min-h-11 items-center self-start font-semibold text-accent no-underline"
    >
      {{ t('planner.empty.last', { place: name }) }}
    </NuxtLink>
  </div>
</template>
