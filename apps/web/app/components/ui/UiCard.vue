<script setup lang="ts">
// A section with a heading: the heading names the section (aria-labelledby).
const { headingLevel = 2 } = defineProps<{ headingLevel?: 2 | 3 | 4 }>()
const titleId = useId()
</script>

<template>
  <section
    :aria-labelledby="$slots.title ? titleId : undefined"
    class="rounded-xl border border-border bg-surface p-5"
  >
    <component
      :is="`h${headingLevel}`"
      v-if="$slots.title"
      :id="titleId"
      class="font-display mb-3 text-xl font-bold"
    >
      <slot name="title" />
    </component>
    <slot />
  </section>
</template>
