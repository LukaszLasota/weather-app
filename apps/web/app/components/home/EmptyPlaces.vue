<script setup lang="ts">
// No saved place yet: how to add one, and a way back to the search.
const emit = defineEmits<{ add: [] }>()
const { t } = useI18n()
</script>

<template>
  <div
    class="flex flex-col items-start gap-3 rounded-[14px] border-2 border-dashed border-input-border p-5"
  >
    <p class="max-w-150">{{ t('home.places.empty') }}</p>
    <UiButton @click="emit('add')">
      <span aria-hidden="true">+</span>{{ t('home.places.add') }}
    </UiButton>
  </div>
</template>
