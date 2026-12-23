<script setup lang="ts">
import type { ReadyArchive } from '~/utils/climate-archive'

// The records of the whole archive, each with its day or year. Those of one
// calendar date are in ClimateRecords.
const { archive } = defineProps<{ archive: ReadyArchive }>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()

const rows = computed(() => {
  const { warmest, coldest, wettest, warmestYear, coldestYear } = archive.records
  return [
    {
      key: 'warmest',
      value: f.temperature(warmest.value),
      when: f.date(warmest.date),
      tone: 'text-warm'
    },
    {
      key: 'coldest',
      value: f.temperature(coldest.value),
      when: f.date(coldest.date),
      tone: 'text-accent'
    },
    {
      key: 'wettest',
      value: f.precipitation(wettest.value),
      when: f.date(wettest.date),
      tone: ''
    },
    {
      key: 'warmestYear',
      value: f.temperature(warmestYear.mean),
      when: String(warmestYear.year),
      tone: 'text-warm'
    },
    {
      key: 'coldestYear',
      value: f.temperature(coldestYear.mean),
      when: String(coldestYear.year),
      tone: 'text-accent'
    }
  ]
})
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-col gap-3 rounded-2xl border border-border bg-surface p-4 sm:p-6"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold sm:text-xl">
      {{ t('climate.archive.records.title', archive.period) }}
    </h2>
    <dl class="grid grid-cards gap-x-8 gap-y-4">
      <div v-for="row in rows" :key="row.key" class="flex flex-col">
        <dt class="text-muted">{{ t(`climate.archive.records.${row.key}`) }}</dt>
        <dd>
          <span class="text-lg font-semibold" :class="row.tone">{{ row.value }}</span>
          <span class="block text-sm">{{ row.when }}</span>
        </dd>
      </div>
    </dl>
    <p class="text-caption text-muted">{{ t('climate.archive.records.note') }}</p>
  </section>
</template>
