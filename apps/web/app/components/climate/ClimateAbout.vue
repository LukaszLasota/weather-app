<script setup lang="ts">
// Where the climate page's numbers come from, in plain words.
const { period } = defineProps<{ period: { from: number; to: number } }>()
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
    <p class="max-w-4xl">{{ t('climate.about.text', period) }}</p>
    <NuxtLinkLocale to="/sources" class="font-semibold text-accent no-underline">
      {{ t('climate.about.sources') }}
    </NuxtLinkLocale>
  </section>
</template>
