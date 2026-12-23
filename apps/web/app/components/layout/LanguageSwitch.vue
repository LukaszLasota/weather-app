<script setup lang="ts">
// The same page in the other language. Pages the router does not know (the
// error page) have no counterpart, so the link goes to the other home page.
// The visible code starts the accessible name (WCAG 2.5.3), followed by its
// meaning in the other language.
const { t, locale, locales } = useI18n()
const switchLocalePath = useSwitchLocalePath()
const localePath = useLocalePath()

const other = computed(() => locales.value.find((l) => l.code !== locale.value)!)
// The prerendered page has no query, and hydration does not correct an
// attribute: the query comes after it, or a copied link would lack it.
const hydrated = useHydrated()
const target = computed(() => {
  const path = switchLocalePath(other.value.code) || localePath('/', other.value.code)
  return hydrated.value ? path : path.split(/[?#]/)[0]!
})
</script>

<template>
  <NuxtLink
    :to="target"
    :hreflang="other.language"
    class="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg border border-border bg-surface px-2.5 font-semibold text-text no-underline hover:bg-accent-soft"
  >
    {{ t('nav.otherLanguage.code')
    }}<span class="sr-only" :lang="other.language">, {{ t('nav.otherLanguage.label') }}</span>
  </NuxtLink>
</template>
