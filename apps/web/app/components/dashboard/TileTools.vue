<script setup lang="ts">
import type { TileSize } from '@weatherhub/shared'

// What can be done with a tile while the layout is being changed. The handle
// is for a mouse and a finger only: it is no button, and everything it does
// the two arrows do as well. At either end an arrow stays where it is and
// keeps the focus, so it is `aria-disabled`, not `disabled`.
const { name, index, count, size } = defineProps<{
  /** Which tile, for every button: "Now, Kraków". */
  name: string
  index: number
  count: number
  size: TileSize
}>()
const emit = defineEmits<{
  grab: [event: PointerEvent]
  move: [by: -1 | 1]
  resize: [size: TileSize]
  change: []
  remove: []
}>()
const { t } = useI18n()

const wide = computed(() => size === 'wide')
const tools = computed(() => [
  {
    key: 'earlier',
    label: t('dashboard.edit.earlier', { tile: name }),
    icon: 'M19 12H5M11 6l-6 6 6 6',
    off: index === 0,
    run: () => emit('move', -1)
  },
  {
    key: 'later',
    label: t('dashboard.edit.later', { tile: name }),
    icon: 'M5 12h14M13 6l6 6-6 6',
    off: index === count - 1,
    run: () => emit('move', 1)
  },
  {
    key: 'resize',
    label: t(wide.value ? 'dashboard.edit.narrow' : 'dashboard.edit.widen', { tile: name }),
    icon: wide.value ? 'M4 6v12M20 6v12M10 9l-3 3 3 3' : 'M4 6v12M20 6v12M8 12h8M13 9l3 3-3 3',
    off: false,
    run: () => emit('resize', wide.value ? 'small' : 'wide')
  },
  {
    key: 'change',
    label: t('dashboard.edit.change', { tile: name }),
    icon: 'M4 20h4L19 9l-4-4L4 16v4ZM13 7l4 4',
    off: false,
    run: () => emit('change')
  },
  {
    key: 'remove',
    label: t('dashboard.edit.remove', { tile: name }),
    icon: 'M5 7h14M10 7V4h4v3M7 7l1 13h8l1-13M10 11v5M14 11v5',
    off: false,
    run: () => emit('remove')
  }
])
</script>

<template>
  <div
    role="group"
    :aria-label="t('dashboard.edit.tools', { tile: name })"
    class="-mx-4 mt-auto -mb-4 flex flex-wrap border-t border-border py-0.5 text-muted"
  >
    <span
      aria-hidden="true"
      data-tool="grab"
      :title="t('dashboard.edit.grab')"
      class="inline-flex size-11 cursor-grab touch-none items-center justify-center rounded-lg select-none hover:bg-accent-soft active:cursor-grabbing"
      @pointerdown="emit('grab', $event)"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
        <circle
          v-for="dot in 6"
          :key="dot"
          :cx="dot % 2 ? 9 : 15"
          :cy="6 * Math.ceil(dot / 2)"
          r="1.8"
        />
      </svg>
    </span>
    <button
      v-for="tool in tools"
      :key="tool.key"
      type="button"
      :data-tool="tool.key"
      :aria-label="tool.label"
      :title="tool.label"
      :aria-disabled="tool.off || undefined"
      :aria-haspopup="tool.key === 'change' ? 'dialog' : undefined"
      class="inline-flex size-11 items-center justify-center rounded-lg hover:bg-accent-soft aria-disabled:cursor-default aria-disabled:opacity-40 aria-disabled:hover:bg-transparent"
      :class="{ 'ml-auto': tool.key === 'resize' }"
      @click="tool.off || tool.run()"
    >
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
        <path
          :d="tool.icon"
          stroke="currentColor"
          stroke-width="2"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </button>
  </div>
</template>
