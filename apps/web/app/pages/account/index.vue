<script setup lang="ts">
import { SIGN_IN_ERRORS } from '@weatherhub/shared'
import { useAccountStore } from '~/stores/account'
import { useAccountSyncStore } from '~/stores/account-sync'
import { accountFailureText } from '~/utils/account'
import { focusPage } from '~/utils/focus'

const { t, d } = useI18n()
const route = useRoute()
const store = useAccountStore()
const sync = useAccountSyncStore()

// After a sign-in there is no marker yet: this page is where it ends. It asks
// once the store has read the marker, or the answer would count as an old one.
const hydrated = useHydrated()
const asked = ref(false)
watch(
  hydrated,
  async (ready) => {
    if (!ready) return
    if (!store.account) await store.load()
    asked.value = true
  },
  { immediate: true }
)

function onRetry() {
  void store.load()
  focusPage()
}

/** Why Google or GitHub was not added to the account: they send people back here. */
const linkError = computed(() =>
  hydrated.value && !sync.ended
    ? SIGN_IN_ERRORS.find((code) => code === route.query.error)
    : undefined
)

// The buttons go away with the account, and focus with them.
watch(
  () => store.account,
  (now, before) => {
    if (before && !now && document.activeElement === document.body) focusPage()
  },
  { flush: 'post' }
)
onBeforeUnmount(() => (sync.ended = null))

useHead({ title: () => `${t('account.title')} · WeatherHub` })
useSeoMeta({ robots: 'noindex' })
</script>

<template>
  <div class="flex max-w-reading flex-col gap-6">
    <h1 class="font-display text-3xl leading-tight font-bold">{{ t('account.title') }}</h1>

    <UiAlert v-if="linkError" :tone="linkError === 'cancelled' ? 'info' : 'error'" urgent>
      {{ t(`account.signInError.${linkError}`) }}
    </UiAlert>

    <template v-if="store.account">
      <UiCard>
        <div class="flex flex-wrap items-center gap-4">
          <span class="size-16 shrink-0 text-xl"><AccountAvatar :account="store.account" /></span>
          <div class="flex min-w-0 flex-1 basis-40 flex-col">
            <h2 class="text-lead font-semibold">{{ store.account.name }}</h2>
            <p>{{ store.account.email }}</p>
            <p class="text-sm text-muted">
              {{
                t('account.since', {
                  date: d(new Date(store.account.createdAt), { dateStyle: 'long' })
                })
              }}
            </p>
          </div>
        </div>
        <p class="mt-4">{{ t('account.synced') }}</p>
      </UiCard>
      <AccountFailure v-if="sync.failure" :title="t('account.notSynced')" :failure="sync.failure" />
      <AccountMethods :key="store.account.id" :account="store.account" />
      <AccountDevices :key="`devices-${store.account.id}`" :account-id="store.account.id" />
      <AccountPush :key="`push-${store.account.id}`" :account-id="store.account.id" />
      <AccountSignOut :account-id="store.account.id" />
      <AccountData :account="store.account" />
    </template>
    <UiAlert v-else-if="store.failure" tone="error">
      <template #title>{{ t('account.loadFailed') }}</template>
      <div class="flex flex-col items-start gap-3">
        <p>{{ accountFailureText(store.failure, t) }}</p>
        <UiButton @click="onRetry">{{ t('place.error.retry') }}</UiButton>
      </div>
    </UiAlert>
    <div v-else-if="asked && !store.loading" class="flex flex-col items-start gap-3">
      <UiAlert v-if="sync.ended" :tone="sync.ended === 'unknown' ? 'warning' : 'info'" urgent>
        {{ t(`account.left.${sync.ended}`) }}
      </UiAlert>
      <p v-else>{{ t('account.signedOut') }}</p>
      <NuxtLinkLocale to="/account/sign-in" class="underline underline-offset-2">{{
        t('account.button.signIn')
      }}</NuxtLinkLocale>
    </div>
    <div v-else aria-busy="true">
      <p class="sr-only">{{ t('account.loading') }}</p>
      <UiSkeleton class="h-26 w-full" />
    </div>
  </div>
</template>
