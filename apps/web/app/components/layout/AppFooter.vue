<script setup lang="ts">
// Credits for the sources in use and the links every page carries. Storybook
// is a separate static site under /storybook/, outside the app's router.
const { t } = useI18n()
const localePath = useLocalePath()

const REPOSITORY = 'https://github.com/LukaszLasota/weather-app'
</script>

<template>
  <footer class="border-t border-border bg-surface">
    <div
      class="mx-auto flex max-w-page flex-col gap-3 px-6 py-5 text-sm text-muted sm:flex-row sm:items-start sm:justify-between"
    >
      <p class="max-w-reading">{{ t('footer.attribution') }}</p>
      <nav :aria-label="t('footer.links')">
        <ul class="flex flex-wrap gap-x-5 gap-y-2">
          <li>
            <NuxtLink :to="localePath('/sources')" class="text-text underline underline-offset-2">{{
              t('footer.sources')
            }}</NuxtLink>
          </li>
          <li>
            <NuxtLink :to="localePath('/privacy')" class="text-text underline underline-offset-2">{{
              t('footer.privacy')
            }}</NuxtLink>
          </li>
          <li>
            <a :href="REPOSITORY" class="text-text underline underline-offset-2">GitHub</a>
          </li>
          <li>
            <a href="/storybook/" class="text-text underline underline-offset-2">Storybook</a>
          </li>
          <InstallApp />
        </ul>
      </nav>
    </div>
  </footer>
</template>
