<script setup lang="ts">
import { MAX_SAVED_PLACES } from '@weatherhub/shared'
import { useAccountStore } from '~/stores/account'
import { focusPage } from '~/utils/focus'

// What happened to the places and the dashboard when someone signed in, or when their
// session ended by itself. On any page, until it is closed.
const { t, locale } = useI18n()
const store = useAccountStore()

const dropped = computed(() =>
  store.notice?.kind === 'joined'
    ? store.notice.dropped
        .map(({ names }) => names[locale.value] ?? names.pl ?? names.en)
        .join(', ')
    : ''
)

function close() {
  store.notice = null
  focusPage()
}
</script>

<template>
  <div v-if="store.notice" class="mx-auto w-full max-w-page px-6 pt-4">
    <UiAlert :tone="store.notice.kind === 'lost' || dropped ? 'warning' : 'info'" urgent>
      <div class="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div class="flex min-w-0 flex-1 basis-60 flex-col gap-1">
          <p v-if="store.notice.kind === 'lost'">{{ t('account.notice.lost') }}</p>
          <template v-else>
            <p v-if="store.notice.added > 0">
              {{ t('account.notice.joined', { count: store.notice.added }) }}
            </p>
            <p v-if="dropped">
              {{ t('account.notice.dropped', { max: MAX_SAVED_PLACES, places: dropped }) }}
            </p>
            <p v-if="store.notice.replaced">{{ t('account.notice.replaced') }}</p>
          </template>
        </div>
        <UiButton @click="close">{{ t('account.notice.close') }}</UiButton>
      </div>
    </UiAlert>
  </div>
</template>
