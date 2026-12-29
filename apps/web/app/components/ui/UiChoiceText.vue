<script setup lang="ts">
// What a UiChoice or UiCheckbox stands for, with a line about it.
const { about = '' } = defineProps<{ name: string; about?: string }>()
</script>

<template>
  <span class="min-w-0">
    <span class="block font-semibold">{{ name }}</span>
    <span v-if="about" class="block text-sm text-muted">{{ about }}</span>
  </span>
</template>
