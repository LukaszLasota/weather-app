<script setup lang="ts">
import { usePlacesStore } from '~/stores/places'
import { climatePath, placePath, plannerPath } from '~/utils/place-path'

// Start, the dashboard, "Forecast" for the place viewed last once there is
// one, "Planner" and "Climate" (of that place, or a page to pick one), the
// map, and Data sources. There is not always room for all. Below desktop width
// the logo leads to the start page and the forecast to the planner; Data
// sources, on a narrower desktop too, is only in the footer.
const { t, locale } = useI18n()
const places = usePlacesStore()
const forecast = computed(() =>
  places.lastPlace ? placePath(locale.value, places.lastPlace.slug) : null
)

const climate = computed(() => (forecast.value ? climatePath(forecast.value) : null))
const planner = computed(() => (forecast.value ? plannerPath(forecast.value) : null))
const route = useRoute()
const onClimate = computed(() =>
  /^\/\w+\/(climate(\/compare)?|place\/[^/]+\/climate)\/?$/.test(route.path)
)
const onPlanner = computed(() => /^\/\w+\/(place\/[^/]+\/)?planner\/?$/.test(route.path))

const LINK =
  'inline-flex min-h-11 items-center rounded-lg px-2 md:max-lg:px-1.5 xl:px-3 font-medium text-muted no-underline aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent'
</script>

<template>
  <!-- "Forecast" appears once a place has been viewed, and must not push the
       header onto another line when it does. So on phones the menu has a row
       of its own, and on tablets the links stand closer together. -->
  <nav
    :aria-label="t('nav.label')"
    class="flex flex-auto flex-wrap gap-1 max-md:basis-full md:max-lg:gap-0"
  >
    <NuxtLinkLocale to="/" :class="LINK" class="max-lg:hidden">{{ t('nav.start') }}</NuxtLinkLocale>
    <NuxtLinkLocale to="/dashboard" :class="LINK">{{ t('nav.dashboard') }}</NuxtLinkLocale>
    <!-- Every place page counts as "Forecast", not only the one linked; its
         planner too where the menu has no planner, but only for the eye. -->
    <NuxtLink
      v-if="forecast"
      :to="forecast"
      :class="[LINK, onPlanner && 'max-lg:bg-accent-soft max-lg:font-semibold max-lg:text-accent']"
      :aria-current="
        route.path.includes('/place/') && !onClimate && !onPlanner ? 'page' : undefined
      "
    >
      {{ t('nav.forecast') }}
    </NuxtLink>
    <NuxtLink
      v-if="planner"
      :to="planner"
      :class="LINK"
      class="max-lg:hidden"
      :aria-current="onPlanner ? 'page' : undefined"
    >
      {{ t('nav.planner') }}
    </NuxtLink>
    <NuxtLinkLocale
      v-else
      to="/planner"
      :class="LINK"
      class="max-lg:hidden"
      :aria-current="onPlanner ? 'page' : undefined"
    >
      {{ t('nav.planner') }}
    </NuxtLinkLocale>
    <NuxtLink
      v-if="climate"
      :to="climate"
      :class="LINK"
      :aria-current="onClimate ? 'page' : undefined"
    >
      {{ t('nav.climate') }}
    </NuxtLink>
    <NuxtLinkLocale
      v-else
      to="/climate"
      :class="LINK"
      :aria-current="onClimate ? 'page' : undefined"
    >
      {{ t('nav.climate') }}
    </NuxtLinkLocale>
    <NuxtLinkLocale to="/map" :class="LINK">{{ t('nav.map') }}</NuxtLinkLocale>
    <NuxtLinkLocale to="/sources" :class="LINK" class="max-xl:hidden">{{
      t('nav.sources')
    }}</NuxtLinkLocale>
  </nav>
</template>
