<script setup lang="ts">
import { usePlacesStore } from '~/stores/places'
import { climatePath, placePath } from '~/utils/place-path'

// "Climate" before any place has been viewed (or to pick another): search,
// and a link to the place viewed last when there is one.
const { t, locale } = useI18n()
const places = usePlacesStore()

const last = computed(() => {
  const place = places.lastPlace
  if (!place) return null
  const name = place.names[locale.value === 'pl' ? 'pl' : 'en'] ?? Object.values(place.names)[0]
  return name ? { name, to: climatePath(placePath(locale.value, place.slug)) } : null
})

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
