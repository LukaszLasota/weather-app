<script setup lang="ts" generic="T extends string | number">
// One of several answers, as a box to press: a radio button and its label.
// The group and its name are a fieldset around them; `name` ties them together.
const {
  value,
  name,
  round = false,
  disabled = false
} = defineProps<{
  value: T
  name: string
  /** A pill, for short answers side by side. */
  round?: boolean
  disabled?: boolean
}>()
const picked = defineModel<T | null>({ required: true })
</script>

<template>
  <label
    class="flex min-h-11 cursor-pointer items-center gap-2.5 border border-border py-1.5 has-checked:border-accent has-checked:bg-accent-soft has-disabled:cursor-not-allowed has-disabled:opacity-60"
    :class="round ? 'rounded-full px-3.5 font-semibold' : 'rounded-control px-3'"
  >
    <input
      v-model="picked"
      type="radio"
      :value="value"
      :name="name"
      :disabled="disabled"
      class="size-4.5 shrink-0 accent-accent"
    />
    <slot />
  </label>
</template>
