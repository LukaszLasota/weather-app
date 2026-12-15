<script setup lang="ts">
import type { HealthResponse } from '@weatherhub/shared'

// Client only: the static build has no API to call, so the badge checks once the page loads.
const { data, status } = useFetch<HealthResponse>('/api/health', { server: false })

const label = computed(() => {
  if (status.value === 'idle' || status.value === 'pending') return 'Sprawdzam API…'
  return data.value?.status === 'ok' ? 'API działa' : 'API niedostępne'
})
</script>

<template>
  <p role="status">{{ label }}</p>
</template>
