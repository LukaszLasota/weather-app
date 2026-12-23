<script setup lang="ts">
import type { WarningLevel } from '@weatherhub/shared'
import { warningEvent } from '~/utils/warnings'

// "Level 2 warning: Strong wind"; a drought has no level, only its name. On
// the Polish page the event has IMGW's own name; on the English one a name
// without a translation stays in Polish.
const { level, event } = defineProps<{ level: WarningLevel | null; event: string }>()
const { t, locale } = useI18n()

const translated = computed(() => {
  const key = locale.value === 'pl' ? null : warningEvent(event)
  return key ? t(`warnings.event.${key}`) : null
})
</script>

<template>
  <i18n-t :keypath="level ? 'warnings.name' : 'warnings.nameOnly'" tag="span" scope="global">
    <template #level>{{ level }}</template>
    <template #event>
      <template v-if="translated">{{ translated }}</template>
      <span v-else lang="pl">{{ event }}</span>
    </template>
  </i18n-t>
</template>
