<script setup lang="ts">
import type { ClimateResponse } from '@weatherhub/shared'
import type { ApiFailure } from '~/utils/api'
import { failureText } from '~/utils/failure-text'

// What the normals cannot show yet, or show only roughly: a NASA POWER
// stand-in, normals being prepared, a limit with its time, or a failure.
// Nothing for final ERA5 normals.
const { climate, failure = null } = defineProps<{
  climate: ClimateResponse | null
  failure?: ApiFailure | null
}>()
const emit = defineEmits<{ retry: [] }>()
const { t } = useI18n()
const f = useFormat()

const normals = computed(() => climate?.normals ?? null)
const retryTime = computed(() =>
  climate && normals.value?.status === 'unavailable'
    ? f.placeMoment(normals.value.retryAt, climate.location.utcOffsetSeconds)
    : null
)
</script>

<template>
  <UiAlert v-if="failure" tone="error" class="flex flex-col items-start gap-3">
    <template #title>{{ t('climate.state.errorTitle') }}</template>
    <p>{{ failureText(failure, t) }}</p>
    <UiButton @click="emit('retry')">{{ t('climate.state.retry') }}</UiButton>
  </UiAlert>
  <UiAlert v-else-if="normals?.status === 'unavailable'" tone="warning">
    <template #title>{{ t('climate.state.unavailableTitle', { time: retryTime }) }}</template>
    <p>{{ t('climate.state.unavailable') }}</p>
  </UiAlert>
  <p v-else-if="normals?.status === 'preparing'" role="status">
    {{ t('climate.state.preparing') }}
  </p>
  <p
    v-else-if="normals?.status === 'ready' && normals.source === 'power'"
    role="status"
    class="rounded-lg bg-track px-3 py-2.5 text-sm"
  >
    {{ normals.pending ? t('climate.state.standInPending') : t('climate.state.standInFinal') }}
  </p>
</template>
