<script setup lang="ts">
import { useAccountStore } from '~/stores/account'

// To the account, or to signing in. The same size in every state, so nothing
// in the header moves once the browser knows who is signed in.
const { t } = useI18n()
const store = useAccountStore()

const label = computed(() => {
  if (store.account) return t('account.button.signedInAs', { name: store.account.name })
  return store.signedIn ? t('account.button.account') : t('account.button.signIn')
})
</script>

<template>
  <NuxtLinkLocale
    :to="store.signedIn ? '/account' : '/account/sign-in'"
    class="inline-flex size-11 items-center justify-center rounded-lg border border-border bg-surface text-text no-underline hover:bg-accent-soft"
  >
    <span class="sr-only">{{ label }}</span>
    <span v-if="store.account" class="size-8 text-caption">
      <AccountAvatar :account="store.account" readable />
    </span>
    <svg v-else width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <circle cx="12" cy="8" r="4" stroke="currentColor" stroke-width="2" />
      <path
        d="M4 20.5c1-4 4.2-6 8-6s7 2 8 6"
        stroke="currentColor"
        stroke-width="2"
        stroke-linecap="round"
      />
    </svg>
  </NuxtLinkLocale>
</template>
