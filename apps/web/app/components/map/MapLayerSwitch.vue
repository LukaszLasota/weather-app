<script setup lang="ts">
import { RadioGroupItem, RadioGroupRoot } from 'reka-ui'
import { MAP_LAYERS, type MapLayer, parseMapLayer } from '~/utils/map-layers'

// What the map shows: one layer at a time, as a row of radio buttons.
const model = defineModel<MapLayer>({ required: true })
const { t } = useI18n()
const titleId = useId()
</script>

<template>
  <div class="flex flex-wrap items-center gap-x-3 gap-y-1">
    <span :id="titleId" class="text-sm font-semibold">{{ t('map.layer.label') }}</span>
    <RadioGroupRoot
      :model-value="model"
      :aria-labelledby="titleId"
      orientation="horizontal"
      class="flex flex-wrap gap-2"
      @update:model-value="model = parseMapLayer($event)"
    >
      <RadioGroupItem
        v-for="layer in MAP_LAYERS"
        :key="layer"
        :value="layer"
        class="inline-flex min-h-11 cursor-pointer items-center rounded-full border border-input-border bg-surface px-4 font-semibold text-text hover:bg-accent-soft data-[state=checked]:border-accent data-[state=checked]:bg-accent data-[state=checked]:text-on-accent"
      >
        {{ t(`map.layer.${layer}`) }}
      </RadioGroupItem>
    </RadioGroupRoot>
  </div>
</template>
