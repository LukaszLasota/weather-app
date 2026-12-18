<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <main class="mx-auto max-w-2xl px-4 py-16">
    <h1 class="text-4xl font-bold">WeatherHub</h1>
    <p class="mt-2 text-lg">{{ t('home.tagline') }}</p>
    <HealthBadge class="mt-8" />
  </main>
</template>
