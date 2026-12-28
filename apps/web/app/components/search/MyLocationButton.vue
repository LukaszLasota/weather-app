<script setup lang="ts">
import { useGeolocation } from '~/composables/useGeolocation'
import { usePlacesStore } from '~/stores/places'
import { placePath } from '~/utils/place-path'
import { coordsSlug } from '~/utils/place-slug'

// "My location": asks the browser for the position only on click, then opens
// the forecast for /<locale>/place/@lat,lon (rounded to about 1 km). A refusal
// or failure shows a message instead of an empty page.
const { t, locale } = useI18n()
const { locate, status, error } = useGeolocation()
const places = usePlacesStore()

const busy = computed(() => status.value === 'locating')

// The answer can come long after the click (the permission prompt waits for
// the user): if they have left this page by then, stay where they are.
let active = true
onBeforeUnmount(() => {
  active = false
})

async function onClick() {
  if (busy.value) return
  try {
    const { lat, lon } = await locate()
    if (!active) return
    const slug = coordsSlug(lat, lon)
    places.setOwnPosition(slug)
    await navigateTo(placePath(locale.value, slug))
  } catch {
    // The message comes from `error`.
  }
}

// A tap from before the page came alive, marked by EARLY_TAP_SCRIPT. One that
// came between the two is being answered already.
const button = useTemplateRef('button')
onMounted(() => {
  if (button.value?.dataset.earlyTap === 'tapped' && status.value === 'idle') void onClick()
})
</script>

<template>
  <!-- Contents: the button joins the search row, the message goes below it.
       sm:mt lines the button up with the box (the label's line and gap). -->
  <div class="contents">
    <button
      ref="button"
      type="button"
      data-early-tap
      :aria-disabled="busy || undefined"
      class="inline-flex min-h-12 items-center gap-2 self-start sm:mt-label-row rounded-control border border-input-border bg-surface px-4 font-semibold text-text hover:bg-accent-soft aria-disabled:cursor-progress"
      @click="onClick"
    >
      <svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none">
        <path
          d="M12 21s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12Z"
          stroke="currentColor"
          stroke-width="2"
        />
        <circle cx="12" cy="9" r="2.5" stroke="currentColor" stroke-width="2" />
      </svg>
      {{ busy ? t('search.locating') : t('search.myLocation') }}
    </button>
    <UiAlert v-if="error" tone="warning" urgent class="basis-full">
      {{ t(`search.geo.${error}`) }}
    </UiAlert>
  </div>
</template>
