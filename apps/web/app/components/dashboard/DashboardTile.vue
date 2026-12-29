<script setup lang="ts">
import { type DashboardTile, tileKey } from '@weatherhub/shared'
import { usePlaceName } from '~/composables/usePlaceName'
import type { usePlaceWarnings } from '~/composables/usePlaceWarnings'
import { climatePath, placePath, plannerPath } from '~/utils/place-path'
import { placeSlug } from '~/utils/place-slug'

// One tile: what it shows and for which place, as a link to where there is
// more of it, and the data, which each kind asks for itself. Only IMGW's
// warnings come from the board: one request serves them all.
const { tile, imgw } = defineProps<{
  tile: DashboardTile
  imgw: Pick<ReturnType<typeof usePlaceWarnings>, 'at' | 'riversAt' | 'retry'>
}>()
defineSlots<{
  /** While the layout is being changed: what can be done with this tile. */
  tools?: (props: { tileName: string }) => unknown
}>()
const { t, locale } = useI18n()

const place = computed(() => tile.place)
const wide = computed(() => tile.size === 'wide')
/** The data go first: a missing name waits for them (none after a failure). */
const settled = ref(false)
const name = usePlaceName(
  () => place.value,
  () => settled.value
)
const tileName = computed(() =>
  t('dashboard.edit.tile', { kind: t(`dashboard.kind.${tile.kind}`), place: name.value })
)
const to = computed(() => {
  const page = placePath(locale.value, placeSlug({ id: place.value.id, name: name.value }))
  if (tile.kind === 'climate') return climatePath(page)
  return tile.kind === 'planner' ? plannerPath(page) : page
})
// Every kind has TileState at its root, which says when.
const body = computed(() => ({
  place: place.value,
  wide: wide.value,
  onSettled: () => (settled.value = true)
}))
</script>

<template>
  <li
    :data-tile="tileKey(tile)"
    class="@container flex min-w-0 flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4"
    :class="{ 'tile-wide': wide }"
  >
    <h2>
      <NuxtLink :to="to" class="flex min-h-11 flex-col text-text no-underline">
        <span class="font-display text-lg leading-snug font-bold">
          {{ t(`dashboard.kind.${tile.kind}`) }}
        </span>
        <span class="text-sm font-semibold break-words text-accent">
          {{ name }} <span aria-hidden="true">→</span>
        </span>
      </NuxtLink>
    </h2>
    <TileNow v-if="tile.kind === 'now'" v-bind="body" />
    <TileHours v-else-if="tile.kind === 'hours'" v-bind="body" />
    <TileDays v-else-if="tile.kind === 'days'" v-bind="body" />
    <TilePlanner v-else-if="tile.kind === 'planner'" v-bind="body" />
    <TileNormal v-else-if="tile.kind === 'normal'" v-bind="body" />
    <TileAir v-else-if="tile.kind === 'air'" v-bind="body" />
    <TileWarnings
      v-else-if="tile.kind === 'warnings'"
      :state="imgw.at(place)"
      :wide="wide"
      @retry="imgw.retry()"
      @settled="settled = true"
    />
    <TileRiver v-else-if="tile.kind === 'river'" v-bind="body" :warnings="imgw.riversAt(place)" />
    <TileClimate v-else v-bind="body" />
    <slot name="tools" :tile-name="tileName" />
  </li>
</template>
