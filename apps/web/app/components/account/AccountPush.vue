<script setup lang="ts">
import { usePlacesStore } from '~/stores/places'
import { focusPage } from '~/utils/focus'

// Notifications: turning them on for this device and a test of them, then what
// they are about, which is the same for every device of the account.
const { accountId } = defineProps<{ accountId: string }>()
const { t, locale } = useI18n()
const places = usePlacesStore()
const {
  support,
  permission,
  offered,
  on,
  elsewhere,
  settings,
  setSettings,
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

// A link to this card, as from the page of a place, comes before the card is
// here: it is scrolled to once there is something in it.
const route = useRoute()
const ready = computed(
  () => on.value !== null || loadFailure.value !== null || (support.value ?? 'yes') !== 'yes'
)
if (route.hash === '#notifications')
  watch(
    ready,
    (is) => {
      if (!is || !body.value) return
      body.value.closest('section')?.scrollIntoView()
      body.value.focus({ preventScroll: true })
    },
    { flush: 'post', once: true }
  )

/** Not `disabled`: the button pressed keeps the focus. A test takes over 10 seconds. */
const waits = computed(() => busy.value !== null || undefined)
const status = computed(() => {
  if (busy.value) return t(`account.push.busy.${busy.value}`)
  return outcome.value ? t(`account.push.outcome.${outcome.value}`) : ''
})
</script>

<template>
  <UiCard v-if="offered" id="notifications">
    <template #title>{{ t('account.push.title') }}</template>
    <div class="flex flex-col gap-5">
      <div ref="body" tabindex="-1" class="flex flex-col items-start gap-3">
        <template v-if="support === 'install' || support === 'no'">
          <p>{{ t('account.push.text') }}</p>
          <UiAlert>{{ t(`account.push.support.${support}`) }}</UiAlert>
        </template>
        <template v-else-if="loadFailure && on === null">
          <AccountFailure :title="t('account.push.loadFailed')" :failure="loadFailure" />
          <UiButton @click="onRetry">{{ t('place.error.retry') }}</UiButton>
        </template>
        <div v-else-if="on === null" aria-busy="true" class="w-full">
          <p class="sr-only">{{ t('account.loading') }}</p>
          <UiSkeleton class="h-11 w-full" />
        </div>
        <UiAlert v-else-if="permission === 'denied'">{{ t('account.push.blocked') }}</UiAlert>
        <template v-else-if="on">
          <p class="flex items-center gap-2 font-semibold">
            <svg
              viewBox="0 0 24 24"
              fill="none"
              aria-hidden="true"
              class="size-5 shrink-0 text-accent"
            >
              <path
                d="M5 12.5 10 17.5 19 7"
                stroke="currentColor"
                stroke-width="2.5"
                stroke-linecap="round"
                stroke-linejoin="round"
              />
            </svg>
            {{ t('account.push.isOn') }}
          </p>
          <div class="flex flex-wrap gap-3">
            <UiButton :aria-disabled="waits" @click="act(test)">{{
              t('account.push.test')
            }}</UiButton>
            <UiButton :aria-disabled="waits" @click="act(turnOff)">{{
              t('account.push.turnOff')
            }}</UiButton>
          </div>
          <p class="text-sm text-muted">{{ t('account.push.ends') }}</p>
        </template>
        <template v-else-if="places.places.length === 0">
          <!-- The settings below say that a place is needed. -->
          <p v-if="elsewhere">{{ t('account.push.elsewhere') }}</p>
          <AccountPushNoPlaces v-else />
        </template>
        <template v-else>
          <p>{{ t(elsewhere ? 'account.push.elsewhere' : 'account.push.text') }}</p>
          <UiButton variant="primary" :aria-disabled="waits" @click="act(() => turnOn(locale))">{{
            t('account.push.turnOn')
          }}</UiButton>
          <p v-if="!settings" class="text-sm text-muted">{{ t('account.push.start') }}</p>
        </template>
        <AccountFailure
          v-if="failure"
          :title="t(`account.push.failed.${failure.action}`)"
          :failure="failure.why"
        />
        <p role="status" class="text-sm text-muted">{{ status }}</p>
      </div>
      <AccountPushSettings
        v-if="on || (elsewhere && (on === false || support !== 'yes'))"
        :account-id="accountId"
        :saved="settings"
        @saved="setSettings"
      />
    </div>
  </UiCard>
</template>
