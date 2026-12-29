<script setup lang="ts">
// Yes or no, as a box to press: a checkbox and its label. Looks like UiChoice,
// where only one of several can be picked.
const checked = defineModel<boolean>({ required: true })
</script>

<template>
  <label class="choice-box rounded-control px-3">
    <input v-model="checked" type="checkbox" class="size-4.5 shrink-0 accent-accent" />
    <slot />
  </label>
</template>
