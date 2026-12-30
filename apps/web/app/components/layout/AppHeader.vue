<script setup lang="ts">
const { t } = useI18n()
</script>

<template>
  <header class="border-b border-border bg-surface">
    <!-- Closer together on a tablet, and the logo without its word: one row at
         768 px also beside a scrollbar. -->
    <div
      class="mx-auto flex max-w-page flex-wrap items-center gap-x-6 gap-y-3 px-6 py-2.5 md:max-lg:gap-x-2"
    >
      <NuxtLinkLocale
        to="/"
        :aria-label="t('nav.home')"
        class="flex min-h-11 min-w-11 items-center gap-2.5 text-text no-underline"
      >
        <svg width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true">
          <circle cx="12" cy="12" r="5" class="stroke-warm" stroke-width="2" />
          <path
            d="M12 3v2M3 12h2M5.6 5.6 7 7M18.4 5.6 17 7"
            class="stroke-warm"
            stroke-width="2"
            stroke-linecap="round"
          />
          <path
            d="M11 27h12a5 5 0 0 0 0-10 7 7 0 0 0-13 2.5A4 4 0 0 0 11 27Z"
            class="stroke-accent"
            stroke-width="2"
            stroke-linejoin="round"
          />
        </svg>
        <span class="font-display text-xl font-bold md:max-lg:hidden">WeatherHub</span>
      </NuxtLinkLocale>
      <AppNav />
      <div class="flex flex-wrap items-center gap-2 md:max-lg:gap-1.5">
        <LanguageSwitch />
        <UnitsMenu />
        <ThemeToggle />
        <AccountButton />
      </div>
    </div>
  </header>
</template>
