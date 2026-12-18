<script setup lang="ts">
// The full list of sources and licences comes with the "Data sources" page (task 10).
const { t } = useI18n()
</script>

<template>
  <footer class="border-t border-border bg-surface">
    <div class="mx-auto max-w-300 px-6 py-5 text-sm text-muted">
      <p class="max-w-195">{{ t('footer.attribution') }}</p>
    </div>
  </footer>
</template>
