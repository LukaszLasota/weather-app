<script setup lang="ts">
import { citiesByName } from '~/utils/climate-compare'

// One of the cities with an archive since 1940.
const {
  modelValue,
  label,
  other = null,
  waiting = new Set<number>(),
  placeholder = ''
} = defineProps<{
  /** Null: none yet. */
  modelValue: number | null
  label: string
  /** The city picked in another list, which cannot be picked again. */
  other?: number | null
  /** Cities whose archive is still being downloaded. */
  waiting?: ReadonlySet<number>
  /** Said while no city is picked. */
  placeholder?: string
}>()
const emit = defineEmits<{ 'update:modelValue': [city: number] }>()
const { t, locale } = useI18n()
const f = useFormat()
const selectId = useId()
const city = computed({
  get: () => modelValue,
  set: (id) => {
    if (id !== null) emit('update:modelValue', id)
  }
})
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
      <option v-if="placeholder" :value="null" disabled>{{ placeholder }}</option>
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
