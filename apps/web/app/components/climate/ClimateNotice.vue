<script setup lang="ts">
import type { ClimateResponse } from '@weatherhub/shared'
import type { ApiFailure } from '~/utils/api'
import { failureText } from '~/utils/failure-text'

// What the normals cannot show yet, or show only roughly: a NASA POWER
// stand-in, normals being prepared (or taking longer than the page waits),
// a limit with its time, or a failure. Nothing for final ERA5 normals.
// One live region, always in the page, announces the normals being
// prepared and then ready (text inserted with its region is often missed).
const {
  climate,
  failure = null,
  stalled = false
} = defineProps<{
  climate: ClimateResponse | null
  failure?: ApiFailure | null
  /** The normals were still pending when the page stopped asking again. */
  stalled?: boolean
}>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n()
const f = useFormat()

const normals = computed(() => climate?.normals ?? null)
// The time on the user's own clock: it is when they can come back.
const retryTime = computed(() =>
  normals.value?.status === 'unavailable'
    ? new Intl.DateTimeFormat(f.tag.value, { hour: '2-digit', minute: '2-digit' }).format(
        new Date(normals.value.retryAt)
      )
    : null
)

const sawPreparing = ref(false)
watchEffect(() => {
  if (normals.value?.status === 'preparing') sawPreparing.value = true
})
const announcement = computed(() => {
  if (failure) return ''
  if (normals.value?.status === 'preparing') {
    return stalled ? t('climate.state.slow') : t('climate.state.preparingShort')
  }
  return normals.value?.status === 'ready' && sawPreparing.value ? t('climate.state.readyNow') : ''
})
</script>

<template>
  <p role="status" class="sr-only">{{ announcement }}</p>
  <UiAlert v-if="failure" tone="error" class="flex flex-col items-start gap-3">
    <template #title>{{ t('climate.state.errorTitle') }}</template>
    <p>{{ failureText(failure, t) }}</p>
    <UiButton @click="emit('retry')">{{ t('climate.state.retry') }}</UiButton>
  </UiAlert>
  <UiAlert v-else-if="normals?.status === 'unavailable'" tone="warning">
    <template #title>{{ t('climate.state.unavailableTitle', { time: retryTime }) }}</template>
    <p>{{ t('climate.state.unavailable') }}</p>
  </UiAlert>
  <div
    v-else-if="stalled && normals"
    class="flex flex-col items-start gap-3 rounded-lg bg-track px-3 py-2.5 text-sm"
  >
    <p>
      {{
        normals.status === 'preparing' ? t('climate.state.slow') : t('climate.state.standInSlow')
      }}
    </p>
    <UiButton @click="emit('retry')">{{ t('climate.state.checkAgain') }}</UiButton>
  </div>
  <p v-else-if="normals?.status === 'preparing'">{{ t('climate.state.preparing') }}</p>
  <p
    v-else-if="normals?.status === 'ready' && normals.source === 'power'"
    class="rounded-lg bg-track px-3 py-2.5 text-sm"
  >
    {{ normals.pending ? t('climate.state.standInPending') : t('climate.state.standInFinal') }}
  </p>
</template>
