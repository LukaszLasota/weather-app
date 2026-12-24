<script setup lang="ts">
import { useAccountStore } from '~/stores/account'
import { accountFailureText } from '~/utils/account'

const { t, d } = useI18n()
const store = useAccountStore()

// After a sign-in there is no marker yet: this page is where it ends.
const asked = ref(false)
onMounted(async () => {
  if (!store.account) await store.load()
  asked.value = true
})

useHead({ title: () => `${t('account.title')} · WeatherHub` })
useSeoMeta({ robots: 'noindex' })
</script>

<template>
  <div class="flex max-w-reading flex-col gap-6">
    <h1 class="font-display text-3xl leading-tight font-bold">{{ t('account.title') }}</h1>

    <UiCard v-if="store.account">
      <div class="flex items-center gap-4">
        <span class="size-16 shrink-0 text-xl"><AccountAvatar :account="store.account" /></span>
        <div class="flex min-w-0 flex-col">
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
    </UiCard>
    <UiAlert v-else-if="store.failure" tone="error">
      <template #title>{{ t('account.loadFailed') }}</template>
      <div class="flex flex-col items-start gap-3">
        <p>{{ accountFailureText(store.failure, t) }}</p>
        <UiButton @click="store.load()">{{ t('account.retry') }}</UiButton>
      </div>
    </UiAlert>
    <div v-else-if="asked && !store.loading" class="flex flex-col items-start gap-3">
      <p>{{ t('account.signedOut') }}</p>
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
