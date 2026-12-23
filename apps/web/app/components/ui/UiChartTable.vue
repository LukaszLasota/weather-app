<script setup lang="ts">
// What goes under a chart: its legend, and a button that shows the same data
// as a table.
export interface ChartTableRow {
  key: string | number
  /** The first one names the row. `tone` is a text colour class. */
  cells: readonly (string | { text: string; tone: string })[]
}

const { caption, columns, rows } = defineProps<{
  caption: string
  /** Numbers are read down a column by their right edge; words are not. */
  columns: readonly { label: string; words?: boolean }[]
  /** Null while there are none to show. */
  rows: readonly ChartTableRow[] | null
}>()
const { t } = useI18n()
const tableId = useId()
const captionId = useId()

const open = ref(false)
const shown = computed(() => open.value && rows !== null)
const CELL = 'border-b border-border px-3 py-2'
/** Without the first column, whose cells are the rows' headers. */
const views = computed(() =>
  (rows ?? []).map(({ key, cells }) => {
    const [name, ...rest] = cells.map((cell) =>
      typeof cell === 'string' ? { text: cell, tone: '' } : cell
    )
    return { key, name, cells: rest }
  })
)
const align = (column: number) =>
  column === 0 || columns[column]?.words ? 'text-left' : 'text-right'
</script>

<template>
  <div class="flex flex-wrap items-center justify-between gap-3">
    <slot />
    <UiButton
      :disabled="rows === null"
      :aria-expanded="shown"
      :aria-controls="tableId"
      @click="open = !open"
    >
      {{ shown ? t('place.hourly.hideTable') : t('place.hourly.showTable') }}
    </UiButton>
  </div>
  <!-- Focusable, so the table scrolls from the keyboard too. -->
  <div
    v-show="shown"
    :id="tableId"
    role="region"
    :aria-labelledby="captionId"
    tabindex="0"
    class="overflow-auto rounded-lg border border-border"
    :class="{ 'max-h-90': (rows?.length ?? 0) > 10 }"
  >
    <table class="w-full border-separate border-spacing-0 text-sm">
      <caption :id="captionId" class="px-3 py-2.5 text-left font-semibold">
        {{
          caption
        }}
      </caption>
      <thead class="sticky top-0 bg-table-head text-muted">
        <tr>
          <th
            v-for="(column, index) in columns"
            :key="index"
            scope="col"
            :class="[CELL, align(index)]"
            class="font-semibold"
          >
            {{ column.label }}
          </th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="row in views" :key="row.key">
          <th scope="row" :class="CELL" class="text-left font-semibold whitespace-nowrap">
            {{ row.name?.text }}
          </th>
          <td
            v-for="(cell, index) in row.cells"
            :key="index"
            :class="[
              CELL,
              align(index + 1),
              cell.tone && `font-semibold ${cell.tone}`,
              !columns[index + 1]?.words && 'whitespace-nowrap'
            ]"
          >
            {{ cell.text }}
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
