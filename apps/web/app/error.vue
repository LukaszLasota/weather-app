<script setup lang="ts">
import type { NuxtError } from '#app'

// Static hosting serves the app shell for any unknown address, so the app
// itself says "not found" and points back home.
const { error } = defineProps<{ error: NuxtError }>()
const { t } = useI18n()
useAppHead()

const notFound = computed(() => error.statusCode === 404)
useHead({
  title: () => `${t(notFound.value ? 'errors.notFoundTitle' : 'errors.genericTitle')} · WeatherHub`
})
</script>

<template>
  <NuxtLayout>
    <h1 class="font-display text-3xl font-bold">
      {{ t(notFound ? 'errors.notFoundTitle' : 'errors.genericTitle') }}
    </h1>
    <p class="text-muted">{{ t(notFound ? 'errors.notFoundText' : 'errors.genericText') }}</p>
    <p>
      <NuxtLinkLocale to="/" class="font-semibold text-accent underline" @click="clearError()">
        {{ t('errors.backHome') }}
      </NuxtLinkLocale>
    </p>
  </NuxtLayout>
</template>
