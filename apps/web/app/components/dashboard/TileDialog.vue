<script setup lang="ts">
import {
  type DashboardTile,
  MAP_CITIES,
  MAX_TILES,
  type Place,
  type SavedPlace,
  TILE_KINDS,
  TILE_SIZES,
  type TileKind,
  type TileSize,
  canShow,
  tileKey
} from '@weatherhub/shared'
import { useDashboardStore } from '~/stores/dashboard'
import { usePlacesStore } from '~/stores/places'
import { asSavedPlace } from '~/utils/dashboard'
import { type PlaceLanguage, nameIn } from '~/utils/stored-place'

// The window that adds a tile, or changes one: what it shows, for which place
// and how wide. The places offered are those saved, the one viewed last and
// any found here. What there is nothing about for a place cannot be picked.
const { tile = null } = defineProps<{
  /** The tile to change; none to add one. */
  tile?: DashboardTile | null
}>()
const open = defineModel<boolean>({ required: true })
const emit = defineEmits<{
  /** The tile is on the dashboard as chosen. */
  done: [key: string]
  /** The window has gone, and the focus with it. */
  closed: []
}>()
const { t, locale } = useI18n()
const dashboard = useDashboardStore()
const places = usePlacesStore()

const ids = { kind: useId(), place: useId(), size: useId(), note: useId() }
const lang = computed<PlaceLanguage>(() => (locale.value === 'pl' ? 'pl' : 'en'))

const kind = ref<TileKind>('now')
const size = ref<TileSize>('small')
/** The place picked last. A kind there is nothing about for it takes another one meanwhile. */
const picked = shallowRef<SavedPlace | null>(null)
/** Found in this window. */
const found = shallowRef<SavedPlace[]>([])
type Problem = 'place' | 'unfit' | 'exists' | 'full' | 'missing'
const problem = ref<Problem | null>(null)

watch(
  open,
  (now) => {
    if (!now) return
    kind.value = tile?.kind ?? 'now'
    size.value = tile?.size ?? 'small'
    picked.value = tile?.place ?? null
    found.value = []
    problem.value = !tile && (dashboard.tiles?.length ?? 0) >= MAX_TILES ? 'full' : null
  },
  { immediate: true }
)
// What was wrong is about the choice before. At once, so as not to take away what opening says.
watch([kind, picked], () => (problem.value = null), { flush: 'sync' })

const offered = computed(() => {
  const last = places.lastPlace && asSavedPlace(places.lastPlace)
  const all = [tile?.place, ...places.places, last, ...found.value].filter((place) => !!place)
  // A city picked from the list is here once the list is gone.
  if (picked.value && kind.value !== 'climate') all.push(picked.value)
  return [...new Map(all.map((place) => [place.id, place])).values()]
})
const place = computed(() => {
  const fits = (one: SavedPlace | null) => one !== null && canShow(kind.value, one)
  return fits(picked.value) ? picked.value : (offered.value.find(fits) ?? null)
})
const placeId = computed({
  get: () => place.value?.id ?? null,
  set: (id) => {
    picked.value = offered.value.find((one) => one.id === id) ?? null
  }
})
const note = computed(() =>
  kind.value === 'warnings' || kind.value === 'river' || kind.value === 'climate'
    ? t(`dashboard.none.${kind.value}`)
    : ''
)

const choices = useTemplateRef<HTMLElement>('choices')
/** Found by its name: it joins the places offered, picked. */
async function onFound({ id, name, admin1, country, latitude, longitude }: Place) {
  const known = offered.value.find((one) => one.id === id)
  const one = known ?? { id, names: { [lang.value]: name }, admin1, country, latitude, longitude }
  if (!known) found.value = [...found.value, one]
  picked.value = one
  // Away first, so that the same words are said again.
  problem.value = null
  await nextTick()
  // The focus stays in the search: another place, now picked instead, is not the one meant.
  if (!canShow(kind.value, one)) return (problem.value = 'unfit')
  choices.value?.querySelector<HTMLInputElement>('input:checked')?.focus()
}
function onCity(id: number) {
  const { name, latitude, longitude } = MAP_CITIES.find((city) => city.id === id)!
  picked.value = offered.value.find((one) => one.id === id) ?? {
    id,
    names: name,
    admin1: null,
    country: null,
    latitude,
    longitude
  }
}

const problemText = computed(() => {
  const of = place.value
  switch (problem.value) {
    case 'unfit':
      return t('dashboard.dialog.problem.unfit', {
        kind: t(`dashboard.kind.${kind.value}`),
        place: picked.value ? nameIn(picked.value.names, lang.value) : ''
      })
    case 'exists':
      return t('dashboard.dialog.problem.exists', {
        tile: t('dashboard.edit.tile', {
          kind: t(`dashboard.kind.${kind.value}`),
          place: of ? nameIn(of.names, lang.value) : ''
        })
      })
    case 'full':
      return t('dashboard.dialog.problem.full', { max: MAX_TILES })
    case 'place':
    case 'missing':
      return t(`dashboard.dialog.problem.${problem.value}`)
    default:
      return ''
  }
})

async function submit() {
  // Away first, so that the same words are said again.
  problem.value = null
  await nextTick()
  if (!place.value) return (problem.value = 'place')
  const next = { kind: kind.value, size: size.value, place: place.value }
  const result = tile ? dashboard.change(tileKey(tile), next) : dashboard.add(next)
  if (result === 'added' || result === 'changed') emit('done', tileKey(next))
  else problem.value = result
}
</script>

<template>
  <UiDialog
    v-model="open"
    :title="t(tile ? 'dashboard.dialog.change' : 'dashboard.dialog.add')"
    :close="t('dashboard.dialog.close')"
    @closed="emit('closed')"
  >
    <form class="flex flex-col gap-5" @submit.prevent="submit">
      <fieldset class="min-w-0">
        <legend class="mb-2 font-semibold">{{ t('dashboard.dialog.kind') }}</legend>
        <div class="grid grid-kinds gap-2">
          <UiChoice
            v-for="one in TILE_KINDS"
            :key="one"
            v-model="kind"
            :value="one"
            :name="ids.kind"
          >
            <span class="flex min-w-0 flex-col">
              <span class="font-semibold">{{ t(`dashboard.kind.${one}`) }}</span>
              <span class="text-caption text-muted max-sm:hidden">
                {{ t(`dashboard.dialog.about.${one}`) }}
              </span>
            </span>
          </UiChoice>
        </div>
      </fieldset>
      <fieldset
        class="flex min-w-0 flex-col gap-2.5"
        :aria-describedby="note ? ids.note : undefined"
      >
        <legend class="mb-2 font-semibold">{{ t('dashboard.dialog.place') }}</legend>
        <div v-if="offered.length" ref="choices" class="flex flex-wrap gap-2">
          <UiChoice
            v-for="one in offered"
            :key="one.id"
            v-model="placeId"
            :value="one.id"
            :name="ids.place"
            :disabled="!canShow(kind, one)"
            round
          >
            {{ nameIn(one.names, lang) }}
          </UiChoice>
        </div>
        <p v-if="note" :id="ids.note" class="text-sm text-muted">{{ note }}</p>
        <ClimateCitySelect
          v-if="kind === 'climate'"
          :model-value="placeId"
          :label="t('dashboard.dialog.city')"
          :placeholder="t('dashboard.dialog.pickCity')"
          @update:model-value="onCity"
        />
        <PlaceSearch v-else target="pick" :label="t('dashboard.dialog.other')" @pick="onFound" />
      </fieldset>
      <fieldset class="min-w-0">
        <legend class="mb-2 font-semibold">{{ t('dashboard.dialog.size') }}</legend>
        <div class="flex flex-wrap gap-2">
          <UiChoice
            v-for="one in TILE_SIZES"
            :key="one"
            v-model="size"
            :value="one"
            :name="ids.size"
          >
            <span
              aria-hidden="true"
              class="h-4.5 rounded-sm border-2 border-current"
              :class="one === 'wide' ? 'w-9' : 'w-4.5'"
            />
            {{ t(`dashboard.dialog.${one}`) }}
          </UiChoice>
        </div>
      </fieldset>
      <UiAlert v-if="problem" tone="error">{{ problemText }}</UiAlert>
      <div class="flex flex-wrap gap-2">
        <UiButton type="submit" variant="primary">
          {{ t(tile ? 'dashboard.dialog.submitChange' : 'dashboard.dialog.submitAdd') }}
        </UiButton>
        <UiButton @click="open = false">{{ t('dashboard.dialog.cancel') }}</UiButton>
      </div>
    </form>
  </UiDialog>
</template>
