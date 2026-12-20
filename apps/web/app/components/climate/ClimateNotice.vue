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

// What the region says follows what came before on this place: the first
// answer is not announced (the page says it loaded), a change is. Normals
// being prepared, then a stand-in, then ERA5; or a stand-in that stays.
const sawPreparing = ref(false)
const sawPending = ref(false)
watch(
  () => (climate ? `${climate.location.latitude},${climate.location.longitude}` : ''),
  (place, before) => {
    // Another place (not a retry, which starts from no answer).
    if (place && before && place !== before) sawPreparing.value = sawPending.value = false
  }
)
watchEffect(() => {
  const current = normals.value
  if (current?.status === 'preparing') sawPreparing.value = sawPending.value = true
  if (current?.status === 'ready' && current.pending) sawPending.value = true
})
const announcement = computed(() => {
  const current = normals.value
  if (failure || !current || current.status === 'unavailable') return ''
  if (current.status === 'preparing') {
    return stalled ? t('climate.state.slow') : t('climate.state.preparingShort')
  }
  if (current.source === 'era5') return sawPending.value ? t('climate.state.readyNow') : ''
  if (current.pending) {
    if (stalled) return t('climate.state.standInSlow')
    return sawPreparing.value ? t('climate.state.standInPending') : ''
  }
  return sawPending.value ? t('climate.state.standInFinal') : ''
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
