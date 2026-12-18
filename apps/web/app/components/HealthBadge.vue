<script setup lang="ts">
import type { HealthResponse } from '@weatherhub/shared'

// Client only: the static build has no API to call, so the badge checks once the page loads.
const { t } = useI18n()
const { data, status } = useFetch<HealthResponse>('/api/health', { server: false })

const label = computed(() => {
  if (status.value === 'idle' || status.value === 'pending') return t('home.api.checking')
  return data.value?.status === 'ok' ? t('home.api.ok') : t('home.api.down')
})
</script>

<template>
  <p role="status">{{ label }}</p>
</template>
