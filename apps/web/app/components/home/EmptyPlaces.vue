<script setup lang="ts">
import { useAccountStore } from '~/stores/account'

// No saved place yet: how to add one, and a way back to the search.
const emit = defineEmits<{ add: [] }>()
const { t } = useI18n()
const account = useAccountStore()
</script>

<template>
  <div
    class="flex flex-col items-start gap-3 rounded-tile border-2 border-dashed border-input-border p-5"
  >
    <p class="max-w-150">
      {{ t(account.signedIn ? 'home.places.emptyAccount' : 'home.places.empty') }}
    </p>
    <UiButton @click="emit('add')">
      <span aria-hidden="true">+</span>{{ t('home.places.add') }}
    </UiButton>
  </div>
</template>
