<script setup lang="ts">
// Stage 2 links: Start now; "Forecast" (the last place viewed) and "Data
// sources" join with their pages (plan, tasks 9 and 10).
const { t } = useI18n()
const items = [{ to: '/', label: 'nav.start' }] as const
</script>

<template>
  <nav :aria-label="t('nav.label')" class="flex flex-auto flex-wrap gap-1">
    <NuxtLinkLocale
      v-for="item in items"
      :key="item.to"
      :to="item.to"
      class="inline-flex min-h-11 items-center rounded-lg px-3 font-medium text-muted no-underline aria-[current=page]:bg-accent-soft aria-[current=page]:font-semibold aria-[current=page]:text-accent"
    >
      {{ t(item.label) }}
    </NuxtLinkLocale>
  </nav>
</template>
