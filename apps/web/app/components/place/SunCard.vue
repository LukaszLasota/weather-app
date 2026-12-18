<script setup lang="ts">
import type { ForecastDay } from '@weatherhub/shared'
import { dayLength } from '~/utils/local-time'

// Today's sunrise and sunset in the place's own time; null while loading.
const { day } = defineProps<{ day: ForecastDay | null }>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()

const length = computed(() => {
  const value = day && dayLength(day.sunrise, day.sunset)
  return value ? t('place.sun.duration', value) : '—'
})
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4 sm:p-5"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold">{{ t('place.sun.title') }}</h2>
    <dl class="grid grid-cols-2 gap-x-4 gap-y-2">
      <div>
        <dt class="text-[0.8125rem] text-muted">{{ t('place.sun.sunrise') }}</dt>
        <dd class="font-semibold">
          <template v-if="day">{{ f.time(day.sunrise) }}</template>
          <UiSkeleton v-else width="3.5rem" height="1.5rem" />
        </dd>
      </div>
      <div>
        <dt class="text-[0.8125rem] text-muted">{{ t('place.sun.sunset') }}</dt>
        <dd class="font-semibold">
          <template v-if="day">{{ f.time(day.sunset) }}</template>
          <UiSkeleton v-else width="3.5rem" height="1.5rem" />
        </dd>
      </div>
    </dl>
    <p v-if="day" class="text-sm text-muted">{{ t('place.sun.dayLength', { value: length }) }}</p>
    <UiSkeleton v-else width="10rem" height="1.25rem" />
  </section>
</template>
