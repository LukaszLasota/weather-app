<script setup lang="ts">
import interLatin from '@fontsource-variable/inter/files/inter-latin-wght-normal.woff2?url'
import interLatinExt from '@fontsource-variable/inter/files/inter-latin-ext-wght-normal.woff2?url'

// The <html> language follows the page's locale (pl-PL or en-GB).
const localeHead = useLocaleHead()
const fontPreload = (href: string) =>
  ({ rel: 'preload', as: 'font', type: 'font/woff2', href, crossorigin: '' }) as const

useHead({
  htmlAttrs: { lang: () => localeHead.value.htmlAttrs.lang },
  // Body text: Latin and the Polish letters of Latin Extended, so text does not reflow.
  link: [fontPreload(interLatin), fontPreload(interLatinExt)]
})
</script>

<template>
  <NuxtRouteAnnouncer />
  <NuxtLayout>
    <NuxtPage />
  </NuxtLayout>
</template>
