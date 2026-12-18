<script setup lang="ts">
import {
  PopoverContent,
  PopoverPortal,
  PopoverRoot,
  PopoverTrigger,
  RadioGroupIndicator,
  RadioGroupItem,
  RadioGroupRoot
} from 'reka-ui'
import { TEMPERATURE_UNITS, WIND_UNITS, isTemperatureUnit, isWindUnit } from '~/utils/units'

const { t } = useI18n()
const settings = useSettingsStore()
const ids = { temperature: useId(), wind: useId() }

const groups = computed(() => [
  {
    id: ids.temperature,
    legend: t('units.temperature'),
    options: TEMPERATURE_UNITS,
    model: settings.temperatureUnit,
    set: (value: unknown) => {
      if (isTemperatureUnit(value)) settings.temperatureUnit = value
    }
  },
  {
    id: ids.wind,
    legend: t('units.wind'),
    options: WIND_UNITS,
    model: settings.windUnit,
    set: (value: unknown) => {
      if (isWindUnit(value)) settings.windUnit = value
    }
  }
])

const buttonLabel = computed(() =>
  t('units.button', {
    temperature: t(`units.name.${settings.temperatureUnit}`),
    wind: t(`units.name.${settings.windUnit}`)
  })
)
</script>

<template>
  <PopoverRoot>
    <PopoverTrigger
      :aria-label="buttonLabel"
      class="inline-flex min-h-11 items-center rounded-lg border border-border bg-surface px-3 font-semibold text-text hover:bg-accent-soft"
    >
      {{ t(`units.symbol.${settings.temperatureUnit}`) }} ·
      {{ t(`units.symbol.${settings.windUnit}`) }}
    </PopoverTrigger>
    <PopoverPortal>
      <PopoverContent
        :aria-label="t('units.dialog')"
        align="end"
        :side-offset="8"
        class="z-40 flex w-75 flex-col gap-3.5 rounded-xl border border-border bg-surface p-4 text-text shadow-popover"
      >
        <div v-for="group in groups" :key="group.id" class="flex flex-col gap-1">
          <p :id="group.id" class="font-semibold">{{ group.legend }}</p>
          <RadioGroupRoot
            :model-value="group.model"
            :aria-labelledby="group.id"
            class="flex flex-col"
            @update:model-value="group.set"
          >
            <label
              v-for="option in group.options"
              :key="option"
              class="flex min-h-11 cursor-pointer items-center gap-2.5"
            >
              <RadioGroupItem
                :value="option"
                class="inline-flex size-4.5 items-center justify-center rounded-full border-2 border-input-border data-[state=checked]:border-accent"
              >
                <RadioGroupIndicator class="size-2 rounded-full bg-accent" />
              </RadioGroupItem>
              {{ t(`units.option.${option}`) }}
            </label>
          </RadioGroupRoot>
        </div>
      </PopoverContent>
    </PopoverPortal>
  </PopoverRoot>
</template>
