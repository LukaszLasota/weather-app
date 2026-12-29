<script setup lang="ts">
import {
  type PushSettings,
  WEATHER_KINDS,
  WEATHER_LIMITS,
  type WarningLevel,
  type WeatherKind
} from '@weatherhub/shared'
import { usePlaceCounties } from '~/composables/usePlaceWarnings'
import { usePlacesStore } from '~/stores/places'
import { useSettingsStore } from '~/stores/settings'
import { nameIn } from '~/utils/stored-place'
import { formatPrecipitation, formatTemperature, formatWind } from '~/utils/units'
import { isCityCounty } from '~/utils/warnings'

// What notifications are about, on every device of the account: for which of
// "my places", from which level of IMGW's warnings, and which weather of tomorrow.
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
const toggled = <T,>(list: readonly T[], one: T, on: boolean) => [
  ...list.filter((other) => other !== one),
  ...(on ? [one] : [])
]
const pick = (id: number, on: boolean) =>
  void choose({ places: toggled(settings.value.places, id, on) })
const pickWeather = (kind: WeatherKind, on: boolean) =>
  void choose({ weather: toggled(settings.value.weather, kind, on) })

const units = useSettingsStore()
const limits = computed(() => ({
  frost: formatTemperature(WEATHER_LIMITS.frost, units.temperatureUnit, locale.value),
  heat: formatTemperature(WEATHER_LIMITS.heat, units.temperatureUnit, locale.value),
  wind: formatWind(WEATHER_LIMITS.wind, units.windUnit, locale.value),
  rain: formatPrecipitation(WEATHER_LIMITS.rain, locale.value)
}))

/** A radio button has no value for "none". */
const NONE = 0
const LEVELS = [1, 2, 3, NONE] as const
const level = computed({
  get: () => settings.value.warnings ?? NONE,
  set: (now: WarningLevel | typeof NONE | null) => void choose({ warnings: now || null })
})
const levelName = useId()

const nothing = computed(
  () =>
    (settings.value.warnings === null && settings.value.weather.length === 0) ||
    !rows.value.some(({ checked }) => checked)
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
    <AccountPushGroup v-else :title="t('account.push.places')" :note="t('account.push.placesNote')">
      <UiCheckbox
        v-for="{ id, name, about, checked } in rows"
        :key="id"
        :model-value="checked"
        class="min-h-14"
        @update:model-value="(now) => pick(id, now)"
      >
        <UiChoiceText :name="name" :about="about" />
      </UiCheckbox>
    </AccountPushGroup>
    <AccountPushGroup :title="t('account.push.warnings')" :note="t('account.push.warningsNote')">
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
    </AccountPushGroup>
    <AccountPushGroup :title="t('account.push.weather')" :note="t('account.push.weatherNote')">
      <UiCheckbox
        v-for="one in WEATHER_KINDS"
        :key="one"
        :model-value="settings.weather.includes(one)"
        class="min-h-14"
        @update:model-value="(now) => pickWeather(one, now)"
      >
        <UiChoiceText
          :name="t(`account.push.kind.${one}`)"
          :about="t(`account.push.kindAbout.${one}`, { limit: limits[one] })"
        />
      </UiCheckbox>
    </AccountPushGroup>
    <UiAlert v-if="nothing && rows.length > 0" tone="warning" urgent>
      {{ t('account.push.nothing') }}
    </UiAlert>
    <UiAlert>
      <strong>{{ t('account.push.quiet') }}</strong> {{ t('account.push.quietNote') }}
    </UiAlert>
    <p class="text-sm text-muted">{{ t('account.push.noAlarm') }}</p>
  </div>
</template>
