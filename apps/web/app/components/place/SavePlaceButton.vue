<script setup lang="ts">
// Adds the place to "my places" or takes it off. The page keeps the list
// (stage 2, task 9) and says whether the place is on it; the label names
// the state, so the button needs no aria-pressed as well.
const { saved } = defineProps<{ saved: boolean }>()
const emit = defineEmits<{ toggle: [] }>()
const { t } = useI18n()
</script>

<template>
  <button
    type="button"
    class="inline-flex min-h-11 items-center justify-center gap-2 rounded-control border px-3.5 font-semibold"
    :class="
      saved
        ? 'border-accent bg-accent-soft text-accent'
        : 'border-input-border bg-surface text-text hover:bg-accent-soft'
    "
    @click="emit('toggle')"
  >
    <svg
      width="18"
      height="18"
      viewBox="0 0 24 24"
      :fill="saved ? 'currentColor' : 'none'"
      aria-hidden="true"
    >
      <path
        d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9L12 3Z"
        stroke="currentColor"
        stroke-width="2"
        stroke-linejoin="round"
      />
    </svg>
    {{ saved ? t('place.saved') : t('place.save') }}
  </button>
</template>
