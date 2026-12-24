<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <i18n-t keypath="account.signIn.privacy" tag="p" scope="global" class="text-sm text-muted">
    <template #privacy
      ><NuxtLinkLocale to="/privacy" class="text-text underline underline-offset-2">{{
        t('account.signIn.privacyLink')
      }}</NuxtLinkLocale></template
    >
  </i18n-t>
</template>
