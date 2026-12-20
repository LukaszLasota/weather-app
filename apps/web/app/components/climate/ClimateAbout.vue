<script setup lang="ts">
// Where the climate page's numbers come from, in plain words.
const { period, source } = defineProps<{
  period: { from: number; to: number }
  /** Where the normals shown come from: ERA5, or a NASA POWER stand-in. */
  source: 'era5' | 'power'
}>()
const { t } = useI18n()
const titleId = useId()
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4 sm:p-6"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold sm:text-xl">
      {{ t('climate.about.title') }}
    </h2>
    <p class="max-w-4xl">
      {{ t(source === 'power' ? 'climate.about.textPower' : 'climate.about.text', period) }}
    </p>
    <NuxtLinkLocale to="/sources" class="font-semibold text-accent no-underline">
      {{ t('climate.about.sources') }}
    </NuxtLinkLocale>
  </section>
</template>
