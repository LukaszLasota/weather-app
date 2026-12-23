<script setup lang="ts">
import { ARCHIVE_FROM } from '@weatherhub/shared'
import { failureText } from '~/utils/failure-text'

// The climate of a city of the map since 1940. It has a source and states of
// its own: the normals above may fail or wait without it, and the other way
// round.
const { id } = defineProps<{ id: number }>()
const { t } = useI18n()
const { archive, status, failure, retry } = useClimateArchive(() => id)
const ready = computed(() => (archive.value?.status === 'ready' ? archive.value : null))
const pending = computed(() => (archive.value?.status === 'pending' ? archive.value : null))

const box = useTemplateRef<HTMLElement>('box')
function onRetry() {
  retry()
  // The button goes away with the message: focus stays here, not at the top of the page.
  box.value?.focus({ preventScroll: true })
}
</script>

<template>
  <div ref="box" tabindex="-1" class="focus:outline-none">
    <UiAlert v-if="status === 'error'" tone="error" class="flex flex-col items-start gap-3">
      <template #title>{{ t('climate.archive.errorTitle') }}</template>
      <p>{{ failureText(failure, t) }}</p>
      <UiButton @click="onRetry">{{ t('climate.state.retry') }}</UiButton>
    </UiAlert>
    <UiAlert v-else-if="pending">
      <template #title>{{ t('climate.archive.pendingTitle', { from: ARCHIVE_FROM }) }}</template>
      <p>{{ t('climate.archive.pending', { years: pending.years, of: pending.of }) }}</p>
    </UiAlert>
    <div v-else-if="ready" class="flex flex-col gap-6">
      <ClimateYears :archive="ready" />
      <ClimateArchiveRecords :archive="ready" />
      <NuxtLinkLocale
        :to="{ path: '/climate/compare', query: { a: id } }"
        class="inline-flex min-h-11 items-center self-start font-semibold text-accent no-underline"
      >
        {{ t('climate.compare.linkCity') }}
      </NuxtLinkLocale>
    </div>
    <div v-else class="flex flex-col gap-6" aria-hidden="true">
      <UiSkeleton class="h-96 w-full" />
      <UiSkeleton class="h-64 w-full" />
    </div>
  </div>
</template>
