<script setup lang="ts">
import type { PushSettings, WarningLevel } from '@weatherhub/shared'
import { usePlaceCounties } from '~/composables/usePlaceWarnings'
import { usePlacesStore } from '~/stores/places'
import { nameIn } from '~/utils/stored-place'
import { isCityCounty } from '~/utils/warnings'

// What notifications are about, on every device of the account: for which of
// "my places", and from which level of IMGW's warnings.
const { accountId, saved } = defineProps<{ accountId: string; saved: PushSettings | null }>()
const emit = defineEmits<{ saved: [settings: PushSettings] }>()
const { t, locale } = useI18n()
const places = usePlacesStore()
const { settings, choose, failure, retry } = usePushSettings(
  accountId,
  () => saved,
  (now) => emit('saved', now)
)

const countyOf = usePlaceCounties(() => places.places)
const rows = computed(() =>
  places.places.map((place) => {
    const county = countyOf(place)
    const abroad = place.country
      ? t('account.push.abroadIn', { country: place.country })
      : t('account.push.abroad')
    return {
      id: place.id,
      name: nameIn(place.names, locale.value),
      about: county
        ? t(isCityCounty(county) ? 'warnings.city' : 'warnings.county', { name: county.name })
        : county === null
          ? abroad
          : '',
      checked: settings.value.places.includes(place.id)
    }
  })
)
function pick(id: number, checked: boolean) {
  const others = settings.value.places.filter((one) => one !== id)
  void choose({ places: checked ? [...others, id] : others })
}

/** A radio button has no value for "none". */
const NONE = 0
const LEVELS = [1, 2, 3, NONE] as const
const level = computed({
  get: () => settings.value.warnings ?? NONE,
  set: (now: WarningLevel | typeof NONE | null) => void choose({ warnings: now || null })
})
const levelName = useId()

const nothing = computed(
  () => settings.value.warnings === null || !rows.value.some(({ checked }) => checked)
)

const body = useTemplateRef<HTMLElement>('body')
async function onRetry() {
  await retry()
  await nextTick()
  // The button has gone away with the message.
  if (document.activeElement === document.body) body.value?.focus({ preventScroll: true })
}
</script>

<template>
  <div ref="body" tabindex="-1" class="flex flex-col gap-6 border-t border-border pt-5">
    <p class="text-muted">{{ t('account.push.shared') }}</p>
    <AccountFailure
      v-if="failure"
      :title="t('account.push.failed.settings')"
      :failure="failure.why"
    >
      <span class="block">{{ t('account.push.lastSaved') }}</span>
      <UiButton class="mt-2" @click="onRetry">{{ t('place.error.retry') }}</UiButton>
    </AccountFailure>
    <AccountPushNoPlaces v-if="rows.length === 0" />
    <fieldset v-else class="flex min-w-0 flex-col gap-2.5">
      <legend class="mb-2.5 text-lead font-semibold">{{ t('account.push.places') }}</legend>
      <div class="grid gap-2 sm:grid-cols-2">
        <UiCheckbox
          v-for="{ id, name, about, checked } in rows"
          :key="id"
          :model-value="checked"
          class="min-h-14"
          @update:model-value="(now) => pick(id, now)"
        >
          <UiChoiceText :name="name" :about="about" />
        </UiCheckbox>
      </div>
      <p class="text-sm text-muted">{{ t('account.push.placesNote') }}</p>
    </fieldset>
    <fieldset class="flex min-w-0 flex-col gap-2.5">
      <legend class="mb-2.5 text-lead font-semibold">{{ t('account.push.warnings') }}</legend>
      <div class="grid gap-2 sm:grid-cols-2">
        <UiChoice
          v-for="one in LEVELS"
          :key="one"
          v-model="level"
          :value="one"
          :name="levelName"
          class="min-h-14"
        >
          <UiChoiceText
            :name="t(`account.push.level.${one}`)"
            :about="one === NONE ? '' : t(`account.push.levelAbout.${one}`)"
          />
        </UiChoice>
      </div>
      <p class="text-sm text-muted">{{ t('account.push.warningsNote') }}</p>
    </fieldset>
    <UiAlert v-if="nothing && rows.length > 0" tone="warning" urgent>
      {{ t('account.push.nothing') }}
    </UiAlert>
    <UiAlert>
      <strong>{{ t('account.push.quiet') }}</strong> {{ t('account.push.quietNote') }}
    </UiAlert>
    <p class="text-sm text-muted">{{ t('account.push.noAlarm') }}</p>
  </div>
</template>
