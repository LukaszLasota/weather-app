<script setup lang="ts">
// The board before it is known what is on it: the places of a few tiles.
const { t } = useI18n()
const { text = null } = defineProps<{
  /** What is being waited for, where it is not the page itself. */
  text?: string | null
}>()

const SIZES = ['small', 'small', 'wide', 'wide', 'small', 'small'] as const
</script>

<template>
  <div aria-busy="true" class="flex flex-col gap-4">
    <p v-if="text" class="text-sm text-muted">{{ text }}</p>
    <template v-else>
      <p class="sr-only">{{ t('dashboard.loading') }}</p>
      <UiSkeleton class="h-lh w-72 text-sm" />
    </template>
    <div class="grid grid-dashboard gap-4">
      <div
        v-for="(size, i) in SIZES"
        :key="i"
        class="flex min-h-59 flex-col gap-2.5 rounded-2xl border border-border bg-surface p-4"
        :class="{ 'tile-wide': size === 'wide' }"
      >
        <UiSkeleton class="h-11 w-32" />
        <UiSkeleton class="h-15 w-40" />
        <UiSkeleton class="h-10 w-full" />
      </div>
    </div>
  </div>
</template>
