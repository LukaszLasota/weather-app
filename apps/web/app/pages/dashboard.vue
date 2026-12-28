<script setup lang="ts">
import { useHydrated } from '~/composables/useHydrated'
import { useAccountStore } from '~/stores/account'
import { useAccountSyncStore } from '~/stores/account-sync'
import { useDashboardStore } from '~/stores/dashboard'
import { usePlacesStore } from '~/stores/places'

// "Dashboard": the tiles a person has chosen. The layout is in this browser
// and in the account of someone signed in. Until it is known whether there
// is one, the page never says there is none. It is at least as high as the
// screen, so the footer does not jump when the tiles come.
const { t } = useI18n()
useHead({ title: () => `${t('dashboard.title')} · WeatherHub` })

// Created first, so what they keep is read before `hydrated` turns true.
const dashboard = useDashboardStore()
const account = useAccountStore()
usePlacesStore()
const sync = useAccountSyncStore()
const hydrated = useHydrated()

/** Signed in, with nothing here: the account may have a layout from another device. */
const asking = computed(() => account.signedIn && !dashboard.tiles?.length && !sync.hasRead)
const retrying = ref(false)
const failed = computed(
  () => asking.value && !retrying.value && (account.failure ?? sync.failure) !== null
)
const view = computed(() => {
  if (!hydrated.value) return 'unknown'
  if (dashboard.tiles?.length) return 'board'
  if (failed.value) return 'failed'
  return asking.value ? 'asking' : 'start'
})

const title = useTemplateRef<HTMLElement>('title')
const announcement = ref('')
function onStart(count: number) {
  announcement.value = t('dashboard.start.done', { count })
  // The button went away with the card.
  title.value?.focus()
}
async function onRetry() {
  title.value?.focus()
  retrying.value = true
  try {
    await (account.account ? sync.sync(true) : account.load())
  } finally {
    retrying.value = false
  }
}
</script>

<template>
  <div class="flex min-h-svh flex-col gap-4">
    <h1 ref="title" tabindex="-1" class="font-display text-title font-bold focus:outline-none">
      {{ t('dashboard.title') }}
    </h1>
    <p role="status" class="sr-only">{{ announcement }}</p>
    <DashboardBoard v-if="view === 'board'" />
    <UiAlert v-else-if="view === 'failed'" tone="error">
      <div class="flex flex-col items-start gap-3">
        <p>{{ t('dashboard.account.failed') }}</p>
        <UiButton @click="onRetry">{{ t('place.error.retry') }}</UiButton>
      </div>
    </UiAlert>
    <DashboardWaiting v-else-if="view === 'asking'" :text="t('dashboard.account.loading')" />
    <!-- Which of the two, the head script knows before the page can (main.css). -->
    <template v-else>
      <DashboardWaiting v-if="view === 'unknown'" class="if-dashboard" />
      <DashboardStart
        :ready="hydrated"
        :class="{ 'unless-dashboard': view === 'unknown' }"
        @done="onStart"
      />
    </template>
  </div>
</template>
