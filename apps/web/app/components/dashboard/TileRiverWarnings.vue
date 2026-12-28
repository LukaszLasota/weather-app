<script setup lang="ts">
import { VOIVODESHIPS } from '@weatherhub/shared'
import type { RiverWarnings } from '~/composables/usePlaceWarnings'
import { useWarningTimes } from '~/composables/useWarningTimes'
import { LEVEL_CLASS, warningsNotes } from '~/utils/warnings'

// IMGW's warnings about rivers in the wide river tile: the most serious one,
// or what is known of there being none.
const { warnings } = defineProps<{ warnings: RiverWarnings }>()
const { t, locale } = useI18n()
const { moment, hours } = useWarningTimes()

const known = computed(() => warnings.status === 'ready' || warnings.status === 'error')
const first = computed(() => warnings.warnings[0] ?? null)
const more = computed(() => warnings.warnings.length - 1)
const notes = computed(() => warningsNotes(warnings))
const time = computed(() => warnings.staleSince && moment(warnings.staleSince))
const note = computed(() => {
  const { doubt, none } = notes.value
  if (doubt) return t(`river.warnings.${doubt}`)
  if (!none) return null
  const area = warnings.voivodeship && VOIVODESHIPS[warnings.voivodeship]
  const name = area ? area[locale.value === 'pl' ? 'pl' : 'en'] : ''
  return time.value
    ? t('river.warnings.noneAsOf', { name, time: time.value })
    : t('river.warnings.none', { name })
})
</script>

<template>
  <div v-if="known" class="flex flex-col gap-2.5 text-sm">
    <div
      v-if="first"
      class="flex flex-col gap-1 rounded-lg border px-3 py-2"
      :class="first.level ? LEVEL_CLASS[first.level] : 'border-border'"
    >
      <WarningName :level="first.level" :event="first.event" class="font-semibold" />
      <span>{{ hours(first, warnings.now) }}</span>
    </div>
    <p v-if="more > 0">{{ t('dashboard.warnings.more', { count: more }) }}</p>
    <p v-if="note" class="text-muted">{{ note }}</p>
    <p v-if="notes.old" class="text-muted">{{ t('dashboard.old', { time }) }}</p>
  </div>
</template>
