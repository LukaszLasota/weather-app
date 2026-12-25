<script setup lang="ts">
import { useHydrated } from '~/composables/useHydrated'
import { usePlaceWarnings } from '~/composables/usePlaceWarnings'
import { MAX_SAVED_PLACES } from '@weatherhub/shared'
import { useAccountStore } from '~/stores/account'
import { useAccountSyncStore } from '~/stores/account-sync'
import { usePlacesStore } from '~/stores/places'
import { warningsNotes } from '~/utils/warnings'

// "Your places": a card per saved place, in the order added. The list lives in
// this browser, and in the account of someone signed in; until the page has
// read it, the section shows only its title.
const emit = defineEmits<{ add: [] }>()
const places = usePlacesStore()
const account = useAccountStore()
const sync = useAccountSyncStore()
const hydrated = useHydrated()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()
const title = useTemplateRef('title')
const announcement = ref('')
/** While the account cannot be reached, the last changes are only here. */
const inAccount = computed(() => account.signedIn && !account.failure && !sync.failure)

// One request for all the places' counties and one for the warnings.
const warnings = usePlaceWarnings(() => places.places)
/** Without a sign on a card must not pass for "no warning" when that is not known. */
const warningsNote = computed(() => {
  const states = places.places.map((place) => warnings.at(place))
  const doubts = states.map((state) => warningsNotes(state).doubt)
  if (doubts.includes('failed')) return t('warnings.failedPlaces')
  if (doubts.includes('incomplete')) return t('warnings.incomplete')
  const since = states.find(({ staleSince }) => staleSince)?.staleSince
  return since ? t('warnings.stale', { time: f.polishMoment(since) }) : null
})

function remove(id: number, name: string) {
  places.remove(id)
  // Cleared first, so a second place with the same name is announced too.
  announcement.value = ''
  void nextTick(() => (announcement.value = t('home.places.removed', { place: name })))
  // The removed card took the focused button with it.
  title.value?.focus()
}
</script>

<template>
  <section :aria-labelledby="titleId" class="flex flex-col gap-3">
    <div class="flex flex-wrap items-baseline gap-x-4 gap-y-1">
      <h2 :id="titleId" ref="title" tabindex="-1" class="font-display text-section font-bold">
        {{ t('home.places.title') }}
      </h2>
      <p v-if="hydrated && places.places.length" class="text-sm text-muted">
        {{
          t(inAccount ? 'home.places.countAccount' : 'home.places.count', {
            count: places.places.length,
            max: MAX_SAVED_PLACES
          })
        }}
      </p>
    </div>
    <p role="status" class="sr-only">{{ announcement }}</p>
    <template v-if="hydrated">
      <EmptyPlaces v-if="places.places.length === 0" @add="emit('add')" />
      <p v-if="warningsNote" class="text-sm">{{ warningsNote }}</p>
      <ul v-if="places.places.length > 0" class="grid grid-place-tiles gap-4">
        <SavedPlaceCard
          v-for="place in places.places"
          :key="place.id"
          :place="place"
          :warning="warnings.at(place).warnings[0]"
          @remove="(name) => remove(place.id, name)"
        />
        <li v-if="places.places.length < MAX_SAVED_PLACES" class="flex">
          <button
            type="button"
            class="min-h-30 flex-auto rounded-tile border-2 border-dashed border-input-border font-semibold text-muted hover:bg-accent-soft hover:text-text"
            @click="emit('add')"
          >
            <span aria-hidden="true">+ </span>{{ t('home.places.add') }}
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>
