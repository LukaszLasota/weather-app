<script setup lang="ts">
import { useLastPlaceLink } from '~/composables/useLastPlaceLink'
import { climatePath } from '~/utils/place-path'

// "Climate" before any place has been viewed (or to pick another): search,
// and a link to the place viewed last when there is one.
const { t } = useI18n()
const last = useLastPlaceLink(climatePath)

useHead({ title: () => `${t('climate.title')} · WeatherHub` })
</script>

<template>
  <div class="flex max-w-2xl flex-col gap-4">
    <h1 class="font-display text-title font-bold sm:text-title-lg">
      {{ t('climate.title') }}
    </h1>
    <p>{{ t('climate.empty.text') }}</p>
    <PlaceSearch target="climate" />
    <NuxtLink
      v-if="last"
      :to="last.to"
      class="inline-flex min-h-11 items-center self-start font-semibold text-accent no-underline"
    >
      {{ t('climate.empty.last', { place: last.name }) }}
    </NuxtLink>
    <NuxtLinkLocale
      to="/climate/compare"
      class="inline-flex min-h-11 items-center self-start font-semibold text-accent no-underline"
    >
      {{ t('climate.compare.link') }}
    </NuxtLinkLocale>
  </div>
</template>
