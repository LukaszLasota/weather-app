<script setup lang="ts">
import type { PlaceWarnings } from '~/composables/usePlaceWarnings'
import { useAccountStore } from '~/stores/account'

// Under IMGW's warnings: the way to get the next one as a notification.
const { state } = defineProps<{ state: PlaceWarnings }>()
const { t } = useI18n()
const store = useAccountStore()
const link = 'font-semibold underline underline-offset-2'
</script>

<template>
  <p v-if="state.warnings.length > 0" class="text-sm">
    <NuxtLinkLocale
      v-if="store.signedIn"
      :to="{ path: '/account', hash: '#notifications' }"
      :class="['inline-block py-1', link]"
      >{{ t('warnings.notify.settings') }}</NuxtLinkLocale
    >
    <I18nT v-else keypath="warnings.notify.guest" scope="global">
      <template #signUp>
        <NuxtLinkLocale to="/account/sign-up" :class="link">{{
          t('warnings.notify.signUp')
        }}</NuxtLinkLocale>
      </template>
      <template #signIn>
        <NuxtLinkLocale to="/account/sign-in" :class="link">{{
          t('warnings.notify.signIn')
        }}</NuxtLinkLocale>
      </template>
    </I18nT>
  </p>
</template>
