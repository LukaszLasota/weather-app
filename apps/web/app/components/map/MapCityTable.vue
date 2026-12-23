<script setup lang="ts">
import type { MapCityValue } from '~/utils/map'
import { placePath } from '~/utils/place-path'
import { placeSlug } from '~/utils/place-slug'

// The map as text: every city at the chosen hour, by name, linked to its
// forecast. The only way to the numbers without the map, so it is always shown.
const { cities, time } = defineProps<{
  cities: MapCityValue[]
  /** The chosen hour, in the cities' local time. */
  time: string
}>()
const { t, locale } = useI18n()
const f = useFormat()

const rows = computed(() =>
  [...cities]
    .sort((a, b) => a.name.localeCompare(b.name, f.tag.value))
    .map(({ id, name, hour }) => ({
      id,
      name,
      to: placePath(locale.value, placeSlug({ id, name })),
      temperature: hour && f.temperature(hour.temperature),
      precipitation: hour && f.precipitation(hour.precipitation)
    }))
)

const CELL = 'border-b border-border px-3 py-2'
</script>

<template>
  <!-- Enlarged text can make the table wider than a phone: it scrolls then. -->
  <div class="overflow-x-auto rounded-2xl border border-border bg-surface">
    <table class="w-full border-separate border-spacing-0 text-sm">
      <caption class="px-3 py-3 text-left font-semibold">
        {{
          t('map.table.caption', { day: f.day(time, 'long'), time: f.time(time) })
        }}
      </caption>
      <thead class="bg-table-head text-muted">
        <tr>
          <th scope="col" :class="CELL" class="text-left font-semibold">
            {{ t('map.table.city') }}
          </th>
          <th scope="col" :class="CELL" class="text-right font-semibold">
            {{ t('map.table.temperature') }}
          </th>
          <th scope="col" :class="CELL" class="text-right font-semibold">
            {{ t('map.table.precipitation') }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in rows" :key="row.id">
          <th scope="row" :class="CELL" class="text-left font-semibold">
            <NuxtLink :to="row.to" class="underline underline-offset-2">{{ row.name }}</NuxtLink>
          </th>
          <template v-if="row.temperature !== null">
            <td :class="CELL" class="text-right whitespace-nowrap">{{ row.temperature }}</td>
            <td :class="CELL" class="text-right whitespace-nowrap">{{ row.precipitation }}</td>
          </template>
          <td v-else colspan="2" :class="CELL" class="text-right text-muted">
            {{ t('map.table.noData') }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
