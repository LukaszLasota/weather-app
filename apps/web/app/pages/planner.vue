<script setup lang="ts">
import { useLastPlaceLink } from '~/composables/useLastPlaceLink'
import { plannerPath } from '~/utils/place-path'

// "Planner" before any place has been viewed (or to pick another): search,
// and a link to the place viewed last when there is one.
const { t } = useI18n()
const last = useLastPlaceLink(plannerPath)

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
      v-if="last"
      :to="last.to"
      class="inline-flex min-h-11 items-center self-start font-semibold text-accent no-underline"
    >
      {{ t('planner.empty.last', { place: last.name }) }}
    </NuxtLink>
  </div>
</template>
