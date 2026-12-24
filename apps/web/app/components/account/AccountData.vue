<script setup lang="ts">
import type { Account } from '@weatherhub/shared'
import { useAccountStore } from '~/stores/account'
import { useAccountSyncStore } from '~/stores/account-sync'
import { type ApiFailure, apiGet } from '~/utils/api'

// The account's data as a file, and deleting the account.
const { account } = defineProps<{ account: Account }>()
const { t } = useI18n()
const store = useAccountStore()
const sync = useAccountSyncStore()

const busy = ref<'export' | 'delete' | null>(null)
const exportFailure = shallowRef<ApiFailure | null>(null)
const deleteFailure = shallowRef<ApiFailure | null>(null)
/** Refused, so nothing was deleted. Any other failure says nothing: the account may be gone. */
const refused = computed(() => {
  const { code = null, kind } = deleteFailure.value ?? {}
  return (
    code === 'session_not_fresh' ||
    code === 'account_mismatch' ||
    kind === 'rate_limited' ||
    kind === 'blocked'
  )
})

async function save() {
  if (busy.value) return
  busy.value = 'export'
  exportFailure.value = null
  try {
    const data = await apiGet<object>('/api/account/export', {})
    const file = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(file)
    link.download = `weatherhub-${new Date().toISOString().slice(0, 10)}.json`
    link.click()
    // Not at once: the browser may not have started reading it.
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  } catch (error) {
    exportFailure.value = store.explain(error)
  }
  busy.value = null
}

async function remove() {
  if (busy.value) return
  busy.value = 'delete'
  deleteFailure.value = null
  deleteFailure.value = await sync.deleteAccount(account.id)
  busy.value = null
}
</script>

<template>
  <UiCard>
    <template #title>{{ t('account.data.title') }}</template>
    <div class="flex flex-col items-start gap-3">
      <p>{{ t('account.data.export') }}</p>
      <AccountFailure
        v-if="exportFailure"
        :title="t('account.data.exportFailed')"
        :failure="exportFailure"
      />
      <UiButton @click="save">{{ t('account.data.exportButton') }}</UiButton>
      <p class="mt-3">{{ t('account.data.delete') }}</p>
      <AccountFailure
        v-if="deleteFailure"
        :title="t(refused ? 'account.data.deleteFailed' : 'account.data.deleteUnknown')"
        :failure="deleteFailure"
      />
      <UiConfirm
        :title="t('account.data.confirmTitle')"
        :confirm="t('account.data.confirm')"
        :cancel="t('account.data.cancel')"
        @confirm="remove"
      >
        <template #trigger
          ><UiButton variant="danger">{{ t('account.data.deleteButton') }}</UiButton></template
        >
        <p>{{ t('account.data.confirmText', { email: account.email }) }}</p>
      </UiConfirm>
      <p role="status" class="text-sm text-muted">
        {{ busy ? t(`account.data.busy.${busy}`) : '' }}
      </p>
    </div>
  </UiCard>
</template>
