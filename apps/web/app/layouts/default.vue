<script setup lang="ts">
import { ConfigProvider } from 'reka-ui'
import type { RouteLocationNormalized } from 'vue-router'

// After a navigation inside the app, focus moves to the start of the new
// page's content instead of staying on the link or button that was used
// (NuxtRouteAnnouncer reads the new title). The same page in the other
// language, or with another query, hash or trailing slash, is not a new
// page: focus stays (on the language switch, for example).
const router = useRouter()
const routeBaseName = useRouteBaseName()
const main = useTemplateRef<HTMLElement>('main')
// A page is its route without the locale, plus its params; an address no
// route matches (the not-found page) is its path.
const pageKey = (r: RouteLocationNormalized) =>
  r.name ? `${String(routeBaseName(r))} ${JSON.stringify(r.params)}` : r.path
const samePage = (a: RouteLocationNormalized, b: RouteLocationNormalized) =>
  pageKey(a) === pageKey(b)
const stop = router.afterEach((to, from, failure) => {
  if (failure || samePage(to, from)) return
  void nextTick(() => main.value?.focus({ preventScroll: true }))
})
onBeforeUnmount(stop)
</script>

<template>
  <div class="flex min-h-screen flex-col bg-bg text-text">
    <!-- The page keeps the room of its scrollbar by itself (main.css), so a
         window opened over it must not make up for it once more. -->
    <ConfigProvider :scroll-body="{ padding: false }">
      <SkipLink />
      <AppHeader />
      <OfflineNote />
      <AccountNotice />
      <main
        id="main"
        ref="main"
        tabindex="-1"
        class="mx-auto flex w-full max-w-page flex-1 flex-col gap-6 px-6 pt-7 pb-12 focus:outline-none"
      >
        <slot />
      </main>
      <AppFooter />
    </ConfigProvider>
  </div>
</template>
