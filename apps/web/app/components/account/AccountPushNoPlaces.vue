<script setup lang="ts">
// Notifications are about "my places": without one there is nothing to send.
const { t } = useI18n()
</script>

<template>
  <p>
    {{ t('account.push.noPlaces') }}
    <NuxtLinkLocale to="/" class="font-semibold text-accent underline underline-offset-2">{{
      t('account.push.findPlace')
    }}</NuxtLinkLocale>
  </p>
</template>
