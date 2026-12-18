<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <div class="flex flex-col gap-6">
    <div class="flex flex-col gap-1">
      <h1 class="font-display text-3xl leading-tight font-bold">{{ t('home.title') }}</h1>
      <p class="text-muted">{{ t('home.tagline') }}</p>
    </div>
    <div role="search" class="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-start">
      <PlaceSearch />
      <MyLocationButton />
    </div>
  </div>
</template>
