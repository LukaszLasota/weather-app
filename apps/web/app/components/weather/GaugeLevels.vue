<script setup lang="ts">
import type { Gauge } from '@weatherhub/shared'

// The two levels IMGW marks on a gauge.
const { gauge } = defineProps<{ gauge: Gauge }>()
const { t } = useI18n()
const f = useFormat()
</script>

<template>
  <dl class="grid grid-cols-2 gap-x-4">
    <div>
      <dt class="text-caption text-muted">{{ t('river.warningLevel') }}</dt>
      <dd class="font-semibold">{{ f.level(gauge.warningLevel) }}</dd>
    </div>
    <div>
      <dt class="text-caption text-muted">{{ t('river.alarmLevel') }}</dt>
      <dd class="font-semibold">{{ f.level(gauge.alarmLevel) }}</dd>
    </div>
  </dl>
</template>
