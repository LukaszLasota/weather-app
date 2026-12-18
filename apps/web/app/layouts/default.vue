<template>
  <div class="flex min-h-screen flex-col bg-bg text-text">
    <SkipLink />
    <AppHeader />
    <main
      id="main"
      tabindex="-1"
      class="mx-auto flex w-full max-w-300 flex-1 flex-col gap-6 px-6 pt-7 pb-12 focus:outline-none"
    >
      <slot />
    </main>
    <AppFooter />
  </div>
</template>
