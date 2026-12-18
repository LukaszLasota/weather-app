<script setup lang="ts">
import { useHydrated } from '~/composables/useHydrated'
import { MAX_PLACES, usePlacesStore } from '~/stores/places'

// "Your places": a card per saved place, in the order added. The list lives
// in this browser; until the page has read it, the section shows only its title.
const emit = defineEmits<{ add: [] }>()
const places = usePlacesStore()
const hydrated = useHydrated()
const { t } = useI18n()
const titleId = useId()
const title = useTemplateRef('title')
const announcement = ref('')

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
      <h2
        :id="titleId"
        ref="title"
        tabindex="-1"
        class="font-display text-[1.375rem] font-bold focus:outline-none"
      >
        {{ t('home.places.title') }}
      </h2>
      <p v-if="hydrated && places.places.length" class="text-sm text-muted">
        {{ t('home.places.count', { count: places.places.length, max: MAX_PLACES }) }}
      </p>
    </div>
    <p role="status" class="sr-only">{{ announcement }}</p>
    <template v-if="hydrated">
      <EmptyPlaces v-if="places.places.length === 0" @add="emit('add')" />
      <ul v-else class="grid grid-cols-[repeat(auto-fill,minmax(13.75rem,1fr))] gap-4">
        <SavedPlaceCard
          v-for="place in places.places"
          :key="place.id"
          :place="place"
          @remove="(name) => remove(place.id, name)"
        />
        <li v-if="places.places.length < MAX_PLACES" class="flex">
          <button
            type="button"
            class="min-h-30 flex-auto rounded-[14px] border-2 border-dashed border-input-border font-semibold text-muted hover:bg-accent-soft hover:text-text"
            @click="emit('add')"
          >
            <span aria-hidden="true">+ </span>{{ t('home.places.add') }}
          </button>
        </li>
      </ul>
    </template>
  </section>
</template>
