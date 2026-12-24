<script setup lang="ts">
// Before a form that ends with a mail: whether our mail gets through now. When
// that is not known, sending the form will tell.
const { t } = useI18n()
const { options } = useSignInOptions()
const trouble = computed(() => {
  if (!options.value) return null
  if (!options.value.password) return 'off'
  return options.value.mail === 'ok' ? null : options.value.mail
})
</script>

<template>
  <UiAlert v-if="trouble" tone="warning">{{ t(`account.mail.${trouble}`) }}</UiAlert>
</template>
