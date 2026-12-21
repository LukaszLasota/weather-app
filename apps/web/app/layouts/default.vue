<script setup lang="ts">
// After a navigation inside the app, focus moves to the start of the new
// page's content instead of staying on the link or button that was used
// (NuxtRouteAnnouncer reads the new title). A change of the query
// or hash only is not a new page.
const router = useRouter()
const main = useTemplateRef<HTMLElement>('main')
const stop = router.afterEach((to, from, failure) => {
  if (failure || to.path === from.path) return
  void nextTick(() => main.value?.focus({ preventScroll: true }))
})
onBeforeUnmount(stop)
</script>

<template>
  <div class="flex min-h-screen flex-col bg-bg text-text">
    <SkipLink />
    <AppHeader />
    <main
      id="main"
      ref="main"
      tabindex="-1"
      class="mx-auto flex w-full max-w-300 flex-1 flex-col gap-6 px-6 pt-7 pb-12 focus:outline-none"
    >
      <slot />
    </main>
    <AppFooter />
  </div>
</template>
