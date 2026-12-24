<script setup lang="ts">
// What the pages around signing in have in common.
const { title, intro = '' } = defineProps<{ title: string; intro?: string }>()

useHead({ title: () => `${title} · WeatherHub` })
useSeoMeta({ robots: 'noindex' })
</script>

<template>
  <div class="flex max-w-form flex-col gap-6">
    <div class="flex flex-col gap-1">
      <h1 class="font-display text-3xl leading-tight font-bold">{{ title }}</h1>
      <p v-if="intro" class="text-muted">{{ intro }}</p>
    </div>
    <slot />
  </div>
</template>
