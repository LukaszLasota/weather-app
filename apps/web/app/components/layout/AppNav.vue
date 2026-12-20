<script setup lang="ts">
import { usePlacesStore } from '~/stores/places'
import { placePath } from '~/utils/place-path'

// Stage 2 links: Start, "Forecast" for the place viewed last once there is
// one, and Data sources.
const { t, locale } = useI18n()
const places = usePlacesStore()
const forecast = computed(() =>
  places.lastPlace ? placePath(locale.value, places.lastPlace.slug) : null
)

const LINK =
  'inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-muted no-underline aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent'
</script>

<template>
  <!-- A row of its own on phones: "Forecast" appears once a place has been
       viewed, and must not push the header onto another line when it does. -->
  <nav :aria-label="t('nav.label')" class="flex flex-auto flex-wrap gap-1 max-sm:basis-full">
    <NuxtLinkLocale to="/" :class="LINK">{{ t('nav.start') }}</NuxtLinkLocale>
    <!-- Every place page counts as "Forecast", not only the one linked. -->
    <NuxtLink
      v-if="forecast"
      :to="forecast"
      :class="LINK"
      :aria-current="$route.path.includes('/place/') ? 'page' : undefined"
    >
      {{ t('nav.forecast') }}
    </NuxtLink>
    <NuxtLinkLocale to="/sources" :class="LINK">{{ t('nav.sources') }}</NuxtLinkLocale>
  </nav>
</template>
