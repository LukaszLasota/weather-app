<script setup lang="ts">
// Credits for the sources in use and the links every page carries. The
// privacy policy and the GitHub repository (public from then on) join the
// links in stage 3.
const { t } = useI18n()
const localePath = useLocalePath()
</script>

<template>
  <footer class="border-t border-border bg-surface">
    <div
      class="mx-auto flex max-w-300 flex-col gap-3 px-6 py-5 text-sm text-muted sm:flex-row sm:items-start sm:justify-between"
    >
      <p class="max-w-195">{{ t('footer.attribution') }}</p>
      <nav :aria-label="t('footer.links')">
        <ul class="flex flex-wrap gap-x-5 gap-y-2">
          <li>
            <NuxtLink :to="localePath('/sources')" class="text-text underline underline-offset-2">{{
              t('footer.sources')
            }}</NuxtLink>
          </li>
        </ul>
      </nav>
    </div>
  </footer>
</template>
