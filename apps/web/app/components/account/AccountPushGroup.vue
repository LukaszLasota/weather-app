<script setup lang="ts">
// One question about notifications: its answers as boxes in two columns, and a note under them.
defineProps<{ title: string; note: string }>()
</script>

<template>
  <fieldset class="flex min-w-0 flex-col gap-2.5">
    <legend class="mb-2.5 text-lead font-semibold">{{ title }}</legend>
    <div class="grid gap-2 sm:grid-cols-2"><slot /></div>
    <p class="text-sm text-muted">{{ note }}</p>
  </fieldset>
</template>
