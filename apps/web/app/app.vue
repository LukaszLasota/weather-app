<script setup lang="ts">
// The <html> language follows the page's locale (pl-PL or en-GB).
const localeHead = useLocaleHead()
useHead({ htmlAttrs: { lang: () => localeHead.value.htmlAttrs.lang } })
</script>

<template>
  <NuxtRouteAnnouncer />
  <NuxtPage />
</template>
