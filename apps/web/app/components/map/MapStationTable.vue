<script setup lang="ts">
import { VOIVODESHIPS, type VoivodeshipCode } from '@weatherhub/shared'
import type { MapStation } from '~/utils/map-layers'
import { TONE_CLASS } from '~/utils/map-layers'

/** A station with its texts, in the page's language. */
export interface StationRow extends MapStation {
  /** Polish names, whatever the page's language. */
  name: string
  value: string
  /** The value in a word, with its colour; null without a value. */
  word: string | null
  extra: string
}

// The stations of a map layer as text, the worst first: the way to them by
// keyboard and without the map. A name opens the station's panel.
const { rows, columns } = defineProps<{
  rows: StationRow[]
  caption: string
  columns: { name: string; value: string; extra: string }
}>()
const emit = defineEmits<{ select: [id: string] }>()
const { t, locale } = useI18n()
const f = useFormat()
const filterId = useId()

/** As many rows as fit without making the page long; the rest on request. */
const FIRST_ROWS = 15

const voivodeship = ref<VoivodeshipCode | ''>('')
const whole = ref(false)
const options = computed(() =>
  (Object.keys(VOIVODESHIPS) as VoivodeshipCode[])
    .map((code) => ({ code, name: VOIVODESHIPS[code][locale.value === 'pl' ? 'pl' : 'en'] }))
    .sort((a, b) => a.name.localeCompare(b.name, f.tag.value))
)
const sorted = computed(() => {
  const compare = new Intl.Collator('pl').compare
  return [...rows].sort((a, b) => b.rank - a.rank || compare(a.name, b.name))
})
const found = computed(() =>
  voivodeship.value ? sorted.value.filter((r) => r.voivodeship === voivodeship.value) : sorted.value
)
const shown = computed(() => (whole.value ? found.value : found.value.slice(0, FIRST_ROWS)))
watch(voivodeship, () => (whole.value = false))

const body = useTemplateRef<HTMLElement>('body')
async function showAll() {
  whole.value = true
  await nextTick()
  // The button is gone: on to the first of the rows it brought.
  body.value?.querySelectorAll('button')[FIRST_ROWS]?.focus()
}

const CELL = 'border-b border-border px-2 py-2 first:pl-3 last:pr-3 sm:px-3'
</script>

<template>
  <div class="flex flex-col gap-3 rounded-2xl border border-border bg-surface pt-3">
    <div class="flex flex-col gap-1 px-3">
      <label :for="filterId" class="text-caption text-muted">{{ t('map.stations.filter') }}</label>
      <select
        :id="filterId"
        v-model="voivodeship"
        class="min-h-11 w-full rounded-control border border-input-border bg-surface px-3 text-text"
      >
        <option value="">{{ t('map.stations.everywhere') }}</option>
        <option v-for="{ code, name } in options" :key="code" :value="code">{{ name }}</option>
      </select>
    </div>
    <!-- Enlarged text can make the table wider than a phone: it scrolls then. -->
    <div class="overflow-x-auto">
      <table class="w-full border-separate border-spacing-0 text-sm">
        <caption class="px-3 pb-3 text-left font-semibold">
          {{
            caption
          }}
          <span class="block text-caption font-normal text-muted">
            {{ t('map.stations.shown', { shown: shown.length, all: found.length }) }}
          </span>
        </caption>
        <thead class="bg-table-head text-muted">
          <tr>
            <th scope="col" :class="CELL" class="text-left font-semibold">{{ columns.name }}</th>
            <th scope="col" :class="CELL" class="text-left font-semibold">{{ columns.value }}</th>
            <th scope="col" :class="CELL" class="text-right font-semibold">{{ columns.extra }}</th>
          </tr>
        </thead>
        <tbody ref="body">
          <tr v-for="row in shown" :key="row.id">
            <th scope="row" :class="CELL" class="text-left font-semibold">
              <button
                type="button"
                lang="pl"
                class="min-h-6 cursor-pointer text-left underline underline-offset-2"
                @click="emit('select', row.id)"
              >
                {{ row.name }}
              </button>
            </th>
            <td :class="CELL">
              {{ row.value }}
              <span
                v-if="row.word"
                class="inline-block rounded-full border px-2 font-semibold"
                :class="TONE_CLASS[row.tone]"
                >{{ row.word }}</span
              >
            </td>
            <td :class="CELL" class="text-right whitespace-nowrap">{{ row.extra }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <UiButton v-if="shown.length < found.length" class="mx-3 mb-3 self-start" @click="showAll">
      {{ t('map.stations.all', { count: found.length }) }}
    </UiButton>
  </div>
</template>
