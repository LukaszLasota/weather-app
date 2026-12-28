<script setup lang="ts">
import { type DashboardTile, type TileSize, tileKey } from '@weatherhub/shared'
import { usePlaceWarnings } from '~/composables/usePlaceWarnings'
import { useTileDrag } from '~/composables/useTileDrag'
import { useDashboardStore } from '~/stores/dashboard'

// The tiles in their order. They fill the rows as they come, without
// moving a later one up into a gap: the order on the screen is the order
// in which they are read out. While the layout is being changed each has a
// row of tools, and every change is kept at once.
const { editing = false } = defineProps<{ editing?: boolean }>()
const emit = defineEmits<{
  /** For screen readers: where a tile is now, or how wide. */
  say: [text: string]
  add: []
  change: [tile: DashboardTile]
  remove: [tile: DashboardTile, name: string]
}>()
const { t } = useI18n()
const localePath = useLocalePath()
const dashboard = useDashboardStore()

const tiles = computed(() => dashboard.tiles ?? [])
// One request for the counties of all the places and one for the warnings.
const imgw = usePlaceWarnings(() =>
  tiles.value
    .filter(({ kind, size }) => kind === 'warnings' || (kind === 'river' && size === 'wide'))
    .map(({ place }) => place)
)

const board = useTemplateRef<HTMLElement>('board')
/** Puts the focus on a tile's link, or on one of its tools (TileTools). */
function focusTile(
  key: string,
  part: 'link' | 'earlier' | 'later' | 'resize' | 'change' | 'remove'
) {
  const inside = part === 'link' ? 'h2 a' : `[data-tool="${part}"]`
  board.value?.querySelector<HTMLElement>(`[data-tile="${key}"] ${inside}`)?.focus()
}
defineExpose({ focusTile })

const keys = () => tiles.value.map(tileKey)
function moveTo(key: string, index: number, name: string) {
  dashboard.move(key, index)
  const place = keys().indexOf(key) + 1
  // Taken off in another tab just before.
  if (place === 0) return
  emit('say', t('dashboard.edit.place', { tile: name, index: place, count: tiles.value.length }))
}
async function moveBy(key: string, by: -1 | 1, name: string) {
  moveTo(key, keys().indexOf(key) + by, name)
  // Its element may have been moved, which takes the focus away.
  await nextTick()
  focusTile(key, by < 0 ? 'earlier' : 'later')
}
function resize(key: string, size: TileSize, name: string) {
  dashboard.resize(key, size)
  emit('say', t(`dashboard.edit.sized.${size}`, { tile: name }))
}

let held = ''
const { dragged, places, grab } = useTileDrag({
  board: () => board.value,
  keys,
  layout: () => [editing, ...tiles.value.map((tile) => tileKey(tile) + tile.size)].join(),
  drop: (key, index) => moveTo(key, index, held)
})
function onGrab(event: PointerEvent, key: string, name: string) {
  held = name
  grab(event, key)
}
/** While one is dragged. Less than 0: before the last item, which has no order of its own. */
const orderOf = (key: string) => {
  const place = places.value?.get(key)
  return place === undefined ? undefined : { order: place - tiles.value.length }
}
</script>

<template>
  <div class="flex flex-col gap-4">
    <ul
      ref="board"
      :aria-label="t('dashboard.tiles')"
      class="grid grid-dashboard gap-4"
      :class="{ 'no-scroll-anchor': dragged }"
    >
      <DashboardTile
        v-for="(tile, index) in tiles"
        :key="tileKey(tile)"
        :tile="tile"
        :imgw="imgw"
        :class="{ 'outline-2 outline-accent': dragged === tileKey(tile) }"
        :style="orderOf(tileKey(tile))"
      >
        <template v-if="editing" #tools="{ tileName }">
          <TileTools
            :name="tileName"
            :index="index"
            :count="tiles.length"
            :size="tile.size"
            @grab="(event) => onGrab(event, tileKey(tile), tileName)"
            @move="(by) => moveBy(tileKey(tile), by, tileName)"
            @resize="(size) => resize(tileKey(tile), size, tileName)"
            @change="emit('change', tile)"
            @remove="emit('remove', tile, tileName)"
          />
        </template>
      </DashboardTile>
      <li v-if="editing" class="flex min-w-0">
        <button
          type="button"
          aria-haspopup="dialog"
          class="min-h-22 grow rounded-2xl border-2 border-dashed border-input-border font-semibold text-muted hover:bg-accent-soft"
          @click="emit('add')"
        >
          <span aria-hidden="true">+ </span>{{ t('dashboard.edit.add') }}
        </button>
      </li>
    </ul>
    <p class="text-sm text-muted">
      {{ t('dashboard.sources') }}
      <NuxtLink :to="localePath('/sources')" class="underline underline-offset-2">{{
        t('dashboard.sourcesLink')
      }}</NuxtLink>
    </p>
  </div>
</template>
