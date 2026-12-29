<script setup lang="ts">
import { focusPage } from '~/utils/focus'

// Notifications on this device. A trial for now: they can be turned on, and a
// test shows whether they get through.
const { accountId } = defineProps<{ accountId: string }>()
const { t, locale } = useI18n()
const {
  support,
  permission,
  offered,
  on,
  loadFailure,
  load,
  busy,
  outcome,
  failure,
  turnOn,
  turnOff,
  test
} = usePush(accountId)

function onRetry() {
  void load()
  focusPage()
}

const body = useTemplateRef<HTMLElement>('body')
async function act(action: () => Promise<void>) {
  await action()
  await nextTick()
  // The button may have made way for others.
  if (document.activeElement === document.body) body.value?.focus({ preventScroll: true })
}

/** Not `disabled`: the button pressed keeps the focus. A test takes over 10 seconds. */
const waits = computed(() => busy.value !== null || undefined)
const status = computed(() => {
  if (busy.value) return t(`account.push.busy.${busy.value}`)
  return outcome.value ? t(`account.push.outcome.${outcome.value}`) : ''
})
</script>

<template>
  <UiCard v-if="offered">
    <template #title>{{ t('account.push.title') }}</template>
    <div ref="body" tabindex="-1" class="flex flex-col items-start gap-3">
      <p>{{ t('account.push.text') }}</p>
      <p v-if="support === 'install' || support === 'no'">
        {{ t(`account.push.support.${support}`) }}
      </p>
      <template v-else-if="loadFailure && on === null">
        <AccountFailure :title="t('account.push.loadFailed')" :failure="loadFailure" />
        <UiButton @click="onRetry">{{ t('place.error.retry') }}</UiButton>
      </template>
      <div v-else-if="on === null" aria-busy="true" class="w-full">
        <p class="sr-only">{{ t('account.loading') }}</p>
        <UiSkeleton class="h-11 w-full" />
      </div>
      <UiAlert v-else-if="permission === 'denied'" tone="info">
        {{ t('account.push.blocked') }}
      </UiAlert>
      <template v-else-if="on">
        <p class="font-semibold">{{ t('account.push.isOn') }}</p>
        <p class="text-sm text-muted">{{ t('account.push.ends') }}</p>
        <p id="push-test-hint" class="text-sm text-muted">{{ t('account.push.testHint') }}</p>
        <div class="flex flex-wrap gap-3">
          <UiButton
            variant="primary"
            aria-describedby="push-test-hint"
            :aria-disabled="waits"
            @click="act(test)"
            >{{ t('account.push.test') }}</UiButton
          >
          <UiButton :aria-disabled="waits" @click="act(turnOff)">{{
            t('account.push.turnOff')
          }}</UiButton>
        </div>
      </template>
      <UiButton
        v-else
        variant="primary"
        :aria-disabled="waits"
        @click="act(() => turnOn(locale))"
        >{{ t('account.push.turnOn') }}</UiButton
      >
      <AccountFailure
        v-if="failure"
        :title="t(`account.push.failed.${failure.action}`)"
        :failure="failure.why"
      />
      <p role="status" class="text-sm text-muted">{{ status }}</p>
    </div>
  </UiCard>
</template>
