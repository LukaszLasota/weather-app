<script setup lang="ts">
// Before a form that ends with a mail: whether our mail gets through now. Only
// a hint: when that is not known, or has changed, sending the form will tell.
const { signUp = false } = defineProps<{ signUp?: boolean }>()
const { t } = useI18n()
const { options } = useSignInOptions()
const trouble = computed(() => {
  if (!options.value) return ''
  const { password, mail } = options.value
  if (!password) return t('account.mail.off')
  if (mail === 'failing') return t('account.mail.failing')
  // New passwords have a share of the mail to themselves, which may still be there.
  return mail === 'limited' && signUp ? t('account.failure.mailLimited') : ''
})
</script>

<template>
  <UiAlert v-if="trouble" tone="warning">{{ trouble }}</UiAlert>
</template>
