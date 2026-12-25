<script setup lang="ts">
// A text box with its label, a hint and what is wrong with it. Other
// attributes (`type`, `autocomplete`) go to the box itself; the slot is for a
// button inside it.
defineOptions({ inheritAttrs: false })
const { hint = '', error = '' } = defineProps<{ label: string; hint?: string; error?: string }>()
const value = defineModel<string>({ required: true })

const id = useId()
useEarlyText(id, value)
const describedBy = computed(
  () => [hint && `${id}-hint`, error && `${id}-error`].filter(Boolean).join(' ') || undefined
)
</script>

<template>
  <div class="flex flex-col gap-1.5">
    <label :for="id" class="font-semibold">{{ label }}</label>
    <div class="flex flex-wrap items-center gap-2">
      <input
        v-bind="$attrs"
        :id="id"
        v-model="value"
        :aria-invalid="error ? 'true' : undefined"
        :aria-describedby="describedBy"
        class="min-h-12 min-w-0 flex-1 basis-40 rounded-control border bg-surface px-3.5 text-text"
        :class="error ? 'border-error-text' : 'border-input-border'"
      />
      <slot />
    </div>
    <p v-if="hint" :id="`${id}-hint`" class="text-sm text-muted">{{ hint }}</p>
    <p v-if="error" :id="`${id}-error`" class="text-sm font-semibold text-error-text">
      {{ error }}
    </p>
  </div>
</template>
