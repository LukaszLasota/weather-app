<script setup lang="ts">
const { t } = useI18n()
const settings = useSettingsStore()
</script>

<template>
  <UiIconButton :label="t('theme.dark')" :pressed="settings.isDark" @click="settings.toggleTheme()">
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path
        d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5Z"
        stroke="currentColor"
        stroke-width="2"
        stroke-linejoin="round"
      />
    </svg>
  </UiIconButton>
</template>
