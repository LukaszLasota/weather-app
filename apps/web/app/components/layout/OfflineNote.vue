<script setup lang="ts">
import { useOnline } from '~/composables/useOnline'

// On every page while there is no network: what is shown then, and what does
// not work. The time of the data is beside them, wherever they are.
const online = useOnline()
const { t } = useI18n()
</script>

<template>
  <div v-if="!online" class="mx-auto w-full max-w-page px-6 pt-4">
    <UiAlert tone="info" urgent>
      <template #title>{{ t('offline.title') }}</template>
      <p>{{ t('offline.text') }}</p>
    </UiAlert>
  </div>
</template>
