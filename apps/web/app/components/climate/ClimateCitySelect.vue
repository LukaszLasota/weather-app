<script setup lang="ts">
import { citiesByName } from '~/utils/climate-compare'

// One of the two cities to compare. The other one cannot be picked again.
const city = defineModel<number>({ required: true })
const { label, other, waiting } = defineProps<{
  label: string
  /** The city picked in the other list. */
  other: number
  /** Cities whose archive is still being downloaded. */
  waiting: ReadonlySet<number>
}>()
const { t, locale } = useI18n()
const f = useFormat()
const selectId = useId()
const language = computed(() => (locale.value === 'pl' ? 'pl' : 'en'))
const options = computed(() =>
  citiesByName(language.value, f.tag.value).map(({ id, name }) => ({
    id,
    text: waiting.has(id)
      ? t('climate.compare.waiting', { city: name[language.value] })
      : name[language.value]
  }))
)
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="selectId" class="font-semibold">{{ label }}</label>
    <select
      :id="selectId"
      v-model="city"
      class="min-h-12 w-full rounded-control border border-input-border bg-surface px-3.5 text-text"
    >
      <option
        v-for="option in options"
        :key="option.id"
        :value="option.id"
        :disabled="option.id === other"
      >
        {{ option.text }}
      </option>
    </select>
  </div>
</template>
