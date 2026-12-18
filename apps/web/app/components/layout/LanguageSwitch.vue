<script setup lang="ts">
// The same page in the other language, labelled in that language.
const { t, locale, locales } = useI18n()
const switchLocalePath = useSwitchLocalePath()

const other = computed(() => locales.value.find((l) => l.code !== locale.value)!)
</script>

<template>
  <NuxtLink
    :to="switchLocalePath(other.code)"
    :lang="other.language"
    :hreflang="other.language"
    :aria-label="t('nav.otherLanguage.label')"
    class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border bg-surface px-2.5 font-semibold text-text no-underline hover:bg-accent-soft"
  >
    {{ t('nav.otherLanguage.code') }}
  </NuxtLink>
</template>
