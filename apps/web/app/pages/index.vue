<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <div class="flex flex-col gap-2">
    <h1 class="font-display text-3xl leading-tight font-bold">{{ t('home.title') }}</h1>
    <p class="text-lg text-muted">{{ t('home.tagline') }}</p>
  </div>
</template>
