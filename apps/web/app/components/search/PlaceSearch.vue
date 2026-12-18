<script setup lang="ts">
import type { Place } from '@weatherhub/shared'
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxPortal,
  ComboboxRoot,
  ComboboxViewport
} from 'reka-ui'
import { usePlaceSearch } from '~/composables/usePlaceSearch'
import { placePath } from '~/utils/place-path'
import { placeSlug } from '~/utils/place-slug'

// Place search with suggestions (WAI-ARIA combobox from Reka UI). The API
// filters, so the list shows its answer as is (ignore-filter). One live region
// under the box says what is going on: searching, how many results, nothing
// found, or why it failed. Escape only closes the list: the browser's own
// "clear a search field on Escape" is prevented, so the text stays.
const { t, locale, locales } = useI18n()

const query = ref('')
const lang = computed(() => (locale.value === 'pl' ? 'pl' : 'en'))
const { results, status, failure } = usePlaceSearch(query, lang)

const wantOpen = ref(false)
const open = computed({
  get: () => wantOpen.value && results.value.length > 0,
  set: (value: boolean) => {
    wantOpen.value = value
  }
})
watch(results, (list) => {
  if (list.length > 0) wantOpen.value = true
})

const inputId = useId()
const statusId = useId()

const languageTag = computed(
  () => locales.value.find((l) => l.code === locale.value)?.language ?? locale.value
)

const message = computed(() => {
  switch (status.value) {
    case 'loading':
      return t('search.loading')
    case 'done': {
      if (results.value.length === 0) return t('search.noResults', { query: query.value.trim() })
      const count = results.value.length
      const form = new Intl.PluralRules(languageTag.value).select(count)
      return t(`search.results.${form}`, { count })
    }
    case 'error': {
      const f = failure.value
      if (f?.kind === 'rate_limited')
        return f.retryAfterSeconds
          ? t('search.rateLimited', { seconds: f.retryAfterSeconds })
          : t('search.rateLimitedSoon')
      if (f?.kind === 'unavailable') return t('search.unavailable')
      if (f?.kind === 'network') return t('search.network')
      return t('search.failed')
    }
    default:
      return ''
  }
})

const messageClass = computed(() =>
  status.value === 'error'
    ? 'border-warning-border bg-warning-bg text-warning-text'
    : 'border-border bg-surface text-muted'
)

/** "Małopolskie, Polska": the region and country under the name. */
const where = (place: Place) => [place.admin1, place.country].filter(Boolean).join(', ')

/**
 * Escape closes the list and keeps the text. Preventing the default stops a
 * search field from clearing itself, and Reka then leaves the list to us.
 */
function onEscape(event: KeyboardEvent) {
  event.preventDefault()
  wantOpen.value = false
}

async function go(place: Place | undefined) {
  if (!place) return
  wantOpen.value = false
  await navigateTo(placePath(locale.value, placeSlug(place)))
}
</script>

<template>
  <!-- Escape from the box bubbles here (ComboboxInput keeps its own keydown). -->
  <div class="flex min-w-0 flex-col gap-1.5 sm:flex-1" @keydown.esc="onEscape">
    <label :for="inputId" class="font-semibold">{{ t('search.label') }}</label>
    <ComboboxRoot
      v-model:open="open"
      ignore-filter
      :reset-search-term-on-blur="false"
      :reset-search-term-on-select="false"
      @update:model-value="(value) => go(value as Place | undefined)"
    >
      <ComboboxAnchor class="block">
        <ComboboxInput
          :id="inputId"
          v-model="query"
          type="search"
          autocomplete="off"
          :placeholder="t('search.placeholder')"
          :aria-describedby="message ? statusId : undefined"
          class="min-h-12 w-full rounded-[10px] border border-input-border bg-surface px-3.5 text-text placeholder:text-muted"
        />
      </ComboboxAnchor>
      <ComboboxPortal>
        <ComboboxContent
          :aria-label="t('search.listLabel')"
          position="popper"
          :side-offset="4"
          class="z-20 max-h-[min(24rem,var(--reka-combobox-content-available-height))] w-(--reka-combobox-trigger-width) rounded-xl border border-border bg-surface p-1.5 shadow-popover"
        >
          <ComboboxViewport>
            <ComboboxItem
              v-for="place in results"
              :key="place.id"
              :value="place"
              :text-value="place.name"
              class="flex min-h-12 cursor-pointer flex-col justify-center rounded-lg px-3 py-1.5 data-highlighted:bg-accent-soft"
            >
              <span class="font-semibold">{{ place.name }}</span>
              <span v-if="where(place)" class="text-sm text-muted">{{ where(place) }}</span>
            </ComboboxItem>
          </ComboboxViewport>
        </ComboboxContent>
      </ComboboxPortal>
    </ComboboxRoot>
    <p
      :id="statusId"
      role="status"
      class="rounded-xl border px-3.5 py-3 empty:hidden"
      :class="messageClass"
    >
      {{ message }}
    </p>
  </div>
</template>
