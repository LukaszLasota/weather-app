<script setup lang="ts">
import { focusPage } from '~/utils/focus'

// An item of the footer's list, only where the site can be installed and is
// not yet. On an iPhone no page can ask for that, so the button says how.
const { t } = useI18n()
const { way, ask } = useInstall()
const open = ref(false)
const button = useTemplateRef<HTMLButtonElement>('button')

async function install() {
  if (way.value === 'byHand') return (open.value = true)
  await ask()
  await nextTick()
  // The button went away with the offer.
  if (!way.value) focusPage()
}
</script>

<template>
  <li v-if="way">
    <button
      ref="button"
      type="button"
      :aria-haspopup="way === 'byHand' ? 'dialog' : undefined"
      class="cursor-pointer text-text underline underline-offset-2"
      @click="install"
    >
      {{ t('install.button') }}
    </button>
    <UiDialog
      v-if="way === 'byHand'"
      v-model="open"
      :title="t('install.title')"
      :close="t('install.close')"
      @closed="button?.focus()"
    >
      <ol class="flex list-decimal flex-col gap-2 pl-5">
        <li>{{ t('install.share') }}</li>
        <li>{{ t('install.add') }}</li>
        <li>{{ t('install.confirm') }}</li>
      </ol>
      <p class="text-sm text-muted">{{ t('install.note') }}</p>
    </UiDialog>
  </li>
</template>
