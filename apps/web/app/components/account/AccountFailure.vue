<script setup lang="ts">
import type { ApiFailure } from '~/utils/api'
import { accountFailureText } from '~/utils/account'

// Why something about the account did not work, with the way on: some changes
// need a sign-in from the last 10 minutes.
const { failure } = defineProps<{ title: string; failure: ApiFailure }>()
const { t } = useI18n()
</script>

<template>
  <UiAlert tone="error">
    <template #title>{{ title }}</template>
    {{ accountFailureText(failure, t) }}
    <NuxtLinkLocale
      v-if="failure.code === 'session_not_fresh'"
      to="/account/sign-in"
      class="underline underline-offset-2"
      >{{ t('account.signInAgain') }}</NuxtLinkLocale
    >
    <slot />
  </UiAlert>
</template>
