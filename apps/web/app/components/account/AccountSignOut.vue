<script setup lang="ts">
import { useAccountSyncStore } from '~/stores/account-sync'
import type { ApiFailure } from '~/utils/api'

const { t } = useI18n()
const sync = useAccountSyncStore()

const busy = ref(false)
const failure = shallowRef<ApiFailure | null>(null)

async function signOut(everywhere: boolean) {
  if (busy.value) return
  busy.value = true
  failure.value = null
  failure.value = await sync.signOut(everywhere)
  busy.value = false
}
</script>

<template>
  <UiCard>
    <template #title>{{ t('account.signOut.title') }}</template>
    <div class="flex flex-col items-start gap-3">
      <p>{{ t('account.signOut.text') }}</p>
      <AccountFailure v-if="failure" :title="t('account.signOut.failed')" :failure="failure" />
      <div class="flex flex-wrap gap-3">
        <UiButton @click="signOut(false)">{{ t('account.signOut.here') }}</UiButton>
        <UiButton @click="signOut(true)">{{ t('account.signOut.everywhere') }}</UiButton>
      </div>
      <p role="status" class="text-sm text-muted">{{ busy ? t('account.signOut.busy') : '' }}</p>
    </div>
  </UiCard>
</template>
