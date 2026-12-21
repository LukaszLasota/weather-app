<script setup lang="ts">
// A place address that is wrong or unknown to GeoNames: say so and offer the
// search right here.
const { t } = useI18n()
</script>

<template>
  <div class="flex flex-col gap-4 rounded-2xl border border-border bg-surface p-5 sm:p-6">
    <h1 class="font-display text-display-sm leading-tight font-bold">
      {{ t('place.notFound.title') }}
    </h1>
    <p class="text-muted">{{ t('place.notFound.text') }}</p>
    <div role="search" class="flex flex-col gap-3">
      <PlaceSearch />
    </div>
    <p>
      <NuxtLinkLocale to="/" class="font-semibold text-accent underline">
        {{ t('errors.backHome') }}
      </NuxtLinkLocale>
    </p>
  </div>
</template>
