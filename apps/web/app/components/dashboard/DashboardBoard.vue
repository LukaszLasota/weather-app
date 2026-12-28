<script setup lang="ts">
import { MAX_TILES, tileKey } from '@weatherhub/shared'
import { usePlaceWarnings } from '~/composables/usePlaceWarnings'
import { useAccountStore } from '~/stores/account'
import { useDashboardStore } from '~/stores/dashboard'

// The tiles in their order. They fill the rows as they come, without
// moving a later one up into a gap: the order on the screen is the order
// in which they are read out.
const { t } = useI18n()
const localePath = useLocalePath()
const dashboard = useDashboardStore()
const account = useAccountStore()

const tiles = computed(() => dashboard.tiles ?? [])
// One request for the counties of all the places and one for the warnings.
const imgw = usePlaceWarnings(() =>
  tiles.value
    .filter(({ kind, size }) => kind === 'warnings' || (kind === 'river' && size === 'wide'))
    .map(({ place }) => place)
)
</script>

<template>
  <div class="flex flex-col gap-4">
    <p class="text-sm text-muted">
      {{
        t(account.dashboardSaved ? 'dashboard.countAccount' : 'dashboard.count', {
          count: tiles.length,
          max: MAX_TILES
        })
      }}
    </p>
    <ul :aria-label="t('dashboard.tiles')" class="grid grid-dashboard gap-4">
      <DashboardTile v-for="tile in tiles" :key="tileKey(tile)" :tile="tile" :imgw="imgw" />
    </ul>
    <p class="text-sm text-muted">
      {{ t('dashboard.sources') }}
      <NuxtLink :to="localePath('/sources')" class="underline underline-offset-2">{{
        t('dashboard.sourcesLink')
      }}</NuxtLink>
    </p>
  </div>
</template>
