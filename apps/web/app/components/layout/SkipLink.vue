<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <a
    href="#main"
    class="sr-only z-50 rounded-lg bg-accent px-3.5 py-2.5 font-semibold text-on-accent focus:not-sr-only focus:absolute focus:top-2 focus:left-4"
  >
    {{ t('nav.skip') }}
  </a>
</template>
