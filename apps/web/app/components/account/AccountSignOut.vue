<script setup lang="ts">
import { useAccountSyncStore } from '~/stores/account-sync'
import type { ApiFailure } from '~/utils/api'
import { focusPage } from '~/utils/focus'

const { accountId } = defineProps<{ accountId: string }>()
const { t } = useI18n()
const sync = useAccountSyncStore()

const busy = ref(false)
const failure = shallowRef<ApiFailure | null>(null)
/** The sign-out that would lose the last changes, waiting for a yes. */
const losing = ref<{ everywhere: boolean } | null>(null)

async function signOut(everywhere: boolean, anyway = false) {
  if (busy.value) return
  busy.value = true
  failure.value = null
  losing.value = null
  // Its button has just gone away.
  if (anyway) focusPage()
  const why = await sync.signOut(accountId, { everywhere, losing: anyway })
  if (why?.code === 'unsaved_changes') losing.value = { everywhere }
  else failure.value = why
  busy.value = false
}
</script>

<template>
  <UiCard>
    <template #title>{{ t('account.signOut.title') }}</template>
    <div class="flex flex-col items-start gap-3">
      <p>{{ t('account.signOut.text') }}</p>
      <AccountFailure v-if="failure" :title="t('account.signOut.failed')" :failure="failure" />
      <UiAlert v-if="losing" tone="warning" urgent>
        <div class="flex flex-col items-start gap-3">
          <p>{{ t('account.signOut.unsaved') }}</p>
          <UiButton variant="danger" @click="signOut(losing.everywhere, true)">{{
            t('account.signOut.anyway')
          }}</UiButton>
        </div>
      </UiAlert>
      <div class="flex flex-wrap gap-3">
        <UiButton @click="signOut(false)">{{ t('account.signOut.here') }}</UiButton>
        <UiButton @click="signOut(true)">{{ t('account.signOut.everywhere') }}</UiButton>
      </div>
      <p role="status" class="text-sm text-muted">{{ busy ? t('account.signOut.busy') : '' }}</p>
    </div>
  </UiCard>
</template>
