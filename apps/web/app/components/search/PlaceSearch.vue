<script setup lang="ts">
import type { Place } from '@weatherhub/shared'
import {
  ComboboxAnchor,
  ComboboxContent,
  ComboboxInput,
  ComboboxItem,
  ComboboxPortal,
  ComboboxRoot
} from 'reka-ui'
import { MAX_QUERY_LENGTH, usePlaceSearch } from '~/composables/usePlaceSearch'
import { climatePath, placePath, plannerPath } from '~/utils/place-path'
import { placeSlug } from '~/utils/place-slug'
import { retryWaitText } from '~/utils/retry-wait'

// Place search with suggestions (WAI-ARIA combobox from Reka UI). The API
// filters, so the list shows its answer as is (ignore-filter). One live region
// under the box says what is going on: searching, how many results, nothing
// found, or why it failed. It stays in the page even when empty (no
// display: none), so screen readers hear its first message too. Escape only
// closes the list: the browser's own "clear a search field on Escape" is
// prevented, so the text stays. In a window (`pick`) the next Escape is the
// window's.
const { target = 'forecast', label = '' } = defineProps<{
  /** The page of a picked place that opens. `pick`: none, it is only told. */
  target?: 'forecast' | 'climate' | 'planner' | 'pick'
  /** What the box is called, unless "Search for a place". */
  label?: string
}>()
const emit = defineEmits<{ pick: [place: Place] }>()
const { t, locale, locales } = useI18n()

const query = ref('')
const lang = computed(() => (locale.value === 'pl' ? 'pl' : 'en'))
const { results, status, failure } = usePlaceSearch(query, lang)

const wantOpen = ref(false)
const open = computed({
  // Only answers for the current text: while a newer query waits, even
  // ArrowDown (which Reka lets open the list) shows nothing older.
  get: () => wantOpen.value && status.value === 'done' && results.value.length > 0,
  set: (value: boolean) => {
    wantOpen.value = value
  }
})
watch(results, (list) => {
  if (list.length > 0) wantOpen.value = true
})
// Typing on closes the old list: Enter must not open a place for an older text.
watch(query, () => {
  wantOpen.value = false
})

const inputId = useId()
const statusId = useId()
useEarlyText(inputId, query)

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
      if (f?.kind === 'rate_limited') return rateLimited(f.retryAfterSeconds)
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

/** The wait after a 429 in seconds, minutes or hours (an hour limit can mean 3540 s). */
function rateLimited(seconds: number | null): string {
  const wait = retryWaitText(seconds, t)
  return wait ? t('search.rateLimited', { wait }) : t('search.rateLimitedSoon')
}

/** "Małopolskie, Polska": the region and country under the name. */
const where = (place: Place) => [place.admin1, place.country].filter(Boolean).join(', ')

/**
 * Escape closes the list and keeps the text. Preventing the default stops a
 * search field from clearing itself, and Reka then leaves the list to us.
 */
function onEscape(event: KeyboardEvent) {
  if (target === 'pick' && !open.value) return
  event.preventDefault()
  wantOpen.value = false
}

/** In a window's form Enter would send all of it, for a place picked before. */
function onEnter(event: KeyboardEvent) {
  if (target === 'pick') event.preventDefault()
}

async function go(place: Place | undefined) {
  if (!place) return
  wantOpen.value = false
  if (target === 'pick') {
    query.value = ''
    emit('pick', place)
    return
  }
  const path = placePath(locale.value, placeSlug(place))
  const pages = { forecast: path, climate: climatePath(path), planner: plannerPath(path) }
  await navigateTo(pages[target])
}
</script>

<template>
  <!-- Keys from the box bubble here (ComboboxInput keeps its own keydown). -->
  <div
    class="flex min-w-0 flex-col gap-1.5 sm:flex-1"
    @keydown.esc="onEscape"
    @keydown.enter="onEnter"
  >
    <label :for="inputId" class="font-semibold">{{ label || t('search.label') }}</label>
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
          :maxlength="MAX_QUERY_LENGTH"
          autocomplete="off"
          :placeholder="t('search.placeholder')"
          :aria-describedby="message ? statusId : undefined"
          class="min-h-12 w-full rounded-control border border-input-border bg-surface px-3.5 text-text placeholder:text-muted"
        />
      </ComboboxAnchor>
      <ComboboxPortal>
        <ComboboxContent
          :aria-label="t('search.listLabel')"
          position="popper"
          :side-offset="4"
          class="z-50 max-h-popover w-(--reka-combobox-trigger-width) rounded-xl border border-border bg-surface p-1.5 shadow-popover"
        >
          <!-- Not ComboboxViewport: it writes a <style> into the page, which our policy refuses. -->
          <div role="presentation" class="relative flex-1 overflow-auto">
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
          </div>
        </ComboboxContent>
      </ComboboxPortal>
    </ComboboxRoot>
    <p
      :id="statusId"
      role="status"
      class="rounded-xl border px-3.5 py-3 empty:border-0 empty:p-0"
      :class="messageClass"
    >
      {{ message }}
    </p>
  </div>
</template>
