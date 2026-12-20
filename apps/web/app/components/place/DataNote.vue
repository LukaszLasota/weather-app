<script setup lang="ts">
// Where the numbers come from and in which time zone the times are.
const { timezone } = defineProps<{ timezone: string | null }>()
const { t } = useI18n()
const f = useFormat()
const titleId = useId()

/** "Central European Time (Europe/Warsaw)", or the zone id alone where Intl has no name. */
const zone = computed(() => {
  if (!timezone) return ''
  try {
    const name = new Intl.DateTimeFormat(f.tag.value, {
      timeZone: timezone,
      timeZoneName: 'longGeneric'
    })
      .formatToParts(new Date())
      .find((part) => part.type === 'timeZoneName')?.value
    return name && name !== timezone ? `${name} (${timezone})` : timezone
  } catch {
    return timezone
  }
})
</script>

<template>
  <section
    :aria-labelledby="titleId"
    class="flex flex-col gap-2 rounded-2xl border border-border bg-surface p-4 sm:p-5"
  >
    <h2 :id="titleId" class="font-display text-lg font-bold">{{ t('place.data.title') }}</h2>
    <p class="text-sm">{{ t('place.data.grid') }}</p>
    <p v-if="timezone" class="text-sm text-muted">{{ t('place.data.zone', { zone }) }}</p>
    <UiSkeleton v-else width="12rem" height="1.25rem" />
    <NuxtLinkLocale to="/sources" class="self-start text-sm underline underline-offset-2">{{
      t('place.data.sources')
    }}</NuxtLinkLocale>
  </section>
</template>
