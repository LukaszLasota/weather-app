<script setup lang="ts">
import { focusPage } from '~/utils/focus'

// In place of a form that ended with a mail; the slot says what it is for.
const emit = defineEmits<{ again: [] }>()
const { t } = useI18n()
onMounted(focusPage)

function onAgain() {
  emit('again')
  focusPage()
}
</script>

<template>
  <UiAlert urgent>
    <template #title>{{ t('account.mail.check') }}</template>
    <slot />
  </UiAlert>
  <p class="text-muted">{{ t('account.mail.missing') }}</p>
  <UiButton class="self-start" @click="onAgain">{{ t('account.mail.again') }}</UiButton>
</template>
