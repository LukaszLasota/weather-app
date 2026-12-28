<script setup lang="ts">
import { type DashboardTile, MAX_TILES, tileKey } from '@weatherhub/shared'
import type DashboardBoard from '~/components/dashboard/DashboardBoard.vue'
import type UiButton from '~/components/ui/UiButton.vue'
import { useHydrated } from '~/composables/useHydrated'
import { useAccountStore } from '~/stores/account'
import { useAccountSyncStore } from '~/stores/account-sync'
import { type RemovedTile, useDashboardStore } from '~/stores/dashboard'
import { usePlacesStore } from '~/stores/places'

// "Dashboard": the tiles a person has chosen. The layout is in this browser
// and in the account of someone signed in. Until it is known whether there
// is one, the page never says there is none. It is at least as high as the
// screen, so the footer does not jump when the tiles come.
const { t } = useI18n()
useHead({ title: () => `${t('dashboard.title')} · WeatherHub` })
useSeoMeta({ description: () => t('dashboard.description') })

// Created first, so what they keep is read before `hydrated` turns true.
const dashboard = useDashboardStore()
const account = useAccountStore()
usePlacesStore()
const sync = useAccountSyncStore()
const hydrated = useHydrated()

const editing = ref(false)
/** Signed in, with nothing here: the account may have a layout from another device. */
const asking = computed(() => account.signedIn && !dashboard.tiles?.length && !sync.hasRead)
const retrying = ref(false)
const failed = computed(
  () => asking.value && !retrying.value && (account.failure ?? sync.failure) !== null
)
const view = computed(() => {
  if (!hydrated.value) return 'unknown'
  // The last tile taken off can still be put back.
  if (dashboard.tiles && (dashboard.tiles.length > 0 || editing.value)) return 'board'
  if (failed.value) return 'failed'
  return asking.value ? 'asking' : 'start'
})

const title = useTemplateRef<HTMLElement>('title')
const board = useTemplateRef<InstanceType<typeof DashboardBoard>>('board')
type Button = InstanceType<typeof UiButton>
const startButton = useTemplateRef<Button>('startButton')
const doneButton = useTemplateRef<Button>('doneButton')
const undoButton = useTemplateRef<Button>('undoButton')
/** What had the focus goes away: another element gets it, else the heading. */
async function focusAfter(target: () => Button | null) {
  await nextTick()
  const next = target()?.$el as HTMLElement | undefined
  // The account may be asked now, with the buttons there but not working yet.
  ;(next && !next.hasAttribute('disabled') ? next : title.value)?.focus()
}

/** For screen readers. */
const announcement = ref('')
function onStart(count: number) {
  announcement.value = t('dashboard.start.done', { count })
  title.value?.focus()
}
async function onRetry() {
  title.value?.focus()
  retrying.value = true
  try {
    await (account.account ? sync.sync(true) : account.load())
  } finally {
    retrying.value = false
  }
}

function edit() {
  editing.value = true
  void focusAfter(() => doneButton.value)
}
function done() {
  editing.value = false
  undo.value = null
  void focusAfter(() => startButton.value)
}

/** The tile just taken off, until anything else changes, here or elsewhere. */
const undoId = useId()
const undo = shallowRef<{ removed: RemovedTile; name: string } | null>(null)
watch(
  () =>
    [dashboard.user, ...(dashboard.tiles ?? []).map((tile) => tileKey(tile) + tile.size)].join(),
  () => (undo.value = null),
  { flush: 'sync' }
)
function onRemove(tile: DashboardTile, name: string) {
  const removed = dashboard.remove(tileKey(tile))
  if (removed) undo.value = { removed, name }
  void focusAfter(() => undoButton.value)
}
async function onUndo() {
  const { removed } = undo.value!
  dashboard.restore(removed)
  undo.value = null
  await focusAfter(() => null)
  board.value?.focusTile(tileKey(removed.tile), 'remove')
}

const dialog = ref(false)
/** The tile the window changes; none when it adds one. */
const changed = shallowRef<DashboardTile | null>(null)
let opener: Element | null = null
let focusNext: (() => void) | null = null
function openDialog(tile: DashboardTile | null = null) {
  changed.value = tile
  opener = document.activeElement
  focusNext = null
  dialog.value = true
}
function onChosen(key: string) {
  const part = changed.value ? 'change' : 'link'
  focusNext = () => board.value?.focusTile(key, part)
  dialog.value = false
}
function onClosed() {
  title.value?.focus()
  if (focusNext) focusNext()
  else if (opener instanceof HTMLElement && opener.isConnected) opener.focus()
}

// The person has signed out, perhaps in another tab: a place picked in the
// window may be theirs, also when they had no dashboard.
watch(
  () => [dashboard.user, dashboard.tiles === null] as const,
  ([user, none], [before, noneBefore]) => {
    const left = before !== null && user !== before
    if (!left && (!none || noneBefore)) return
    editing.value = false
    dialog.value = false
  }
)
</script>

<template>
  <div class="flex min-h-svh flex-col gap-4">
    <div class="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div class="flex min-w-0 flex-col gap-1.5">
        <h1
          ref="title"
          tabindex="-1"
          class="font-display text-title font-bold break-words focus:outline-none"
        >
          {{ t('dashboard.title') }}
        </h1>
        <p v-if="view === 'board'" class="text-sm text-muted">
          {{
            t(account.dashboardSaved ? 'dashboard.countAccount' : 'dashboard.count', {
              count: dashboard.tiles?.length ?? 0,
              max: MAX_TILES
            })
          }}
        </p>
        <p v-else-if="view === 'asking'" class="text-sm text-muted">
          {{ t('dashboard.account.loading') }}
        </p>
        <UiSkeleton v-else-if="view === 'unknown'" class="if-dashboard h-lh w-72 text-sm" />
      </div>
      <!-- There before they work, so that nothing moves. -->
      <div
        v-if="view === 'board' || view === 'unknown' || view === 'asking'"
        class="flex flex-wrap gap-2"
        :class="{ 'if-dashboard': view === 'unknown' }"
      >
        <UiButton v-if="!editing" ref="startButton" :disabled="view !== 'board'" @click="edit">
          {{ t('dashboard.edit.start') }}
        </UiButton>
        <UiButton
          :variant="editing ? 'secondary' : 'primary'"
          :disabled="view !== 'board'"
          aria-haspopup="dialog"
          @click="openDialog()"
        >
          <span aria-hidden="true">+</span>{{ t('dashboard.edit.add') }}
        </UiButton>
        <UiButton v-if="editing" ref="doneButton" variant="primary" @click="done">
          {{ t('dashboard.edit.done') }}
        </UiButton>
      </div>
    </div>
    <p role="status" class="sr-only">{{ announcement }}</p>
    <template v-if="view === 'board'">
      <p v-if="editing" class="rounded-xl border border-info-border bg-info-bg px-4 py-3">
        {{ t('dashboard.edit.hint') }}
      </p>
      <div
        v-if="undo"
        class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-surface py-1.5 pr-1.5 pl-4"
      >
        <p :id="undoId" class="min-w-0">{{ t('dashboard.edit.removed', { tile: undo.name }) }}</p>
        <UiButton ref="undoButton" :aria-describedby="undoId" @click="onUndo">
          {{ t('dashboard.edit.undo') }}
        </UiButton>
      </div>
      <DashboardBoard
        ref="board"
        :editing="editing"
        @say="(text) => (announcement = text)"
        @add="openDialog()"
        @change="openDialog"
        @remove="onRemove"
      />
    </template>
    <UiAlert v-else-if="view === 'failed'" tone="error">
      <div class="flex flex-col items-start gap-3">
        <p>{{ t('dashboard.account.failed') }}</p>
        <UiButton @click="onRetry">{{ t('place.error.retry') }}</UiButton>
      </div>
    </UiAlert>
    <DashboardWaiting v-else-if="view === 'asking'" />
    <!-- Which of the two, the head script knows before the page can (main.css). -->
    <template v-else>
      <DashboardWaiting v-if="view === 'unknown'" class="if-dashboard" />
      <DashboardStart
        :ready="hydrated"
        :class="{ 'unless-dashboard': view === 'unknown' }"
        @done="onStart"
        @add="openDialog()"
      />
    </template>
    <TileDialog v-model="dialog" :tile="changed" @done="onChosen" @closed="onClosed" />
  </div>
</template>
