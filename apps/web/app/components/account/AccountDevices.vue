<script setup lang="ts">
import type { AccountSessions } from '@weatherhub/shared'
import { useAccountStore } from '~/stores/account'
import { type ApiFailure, apiSend } from '~/utils/api'
import { focusPage } from '~/utils/focus'

// Where this account is signed in, with a way to end each of the others. This
// device signs out below, where its last changes are saved first.
const { accountId } = defineProps<{ accountId: string }>()
const { t, d } = useI18n()
const store = useAccountStore()

type Session = AccountSessions['sessions'][number]
const isDate = (value: unknown) => typeof value === 'string' && !Number.isNaN(Date.parse(value))
const isSessions = (value: unknown): value is AccountSessions => {
  const { sessions } = (value ?? {}) as Partial<AccountSessions>
  return (
    Array.isArray(sessions) &&
    sessions.every(
      (one) =>
        typeof one?.id === 'string' &&
        (one.device === null || typeof one.device === 'string') &&
        isDate(one.signedInAt) &&
        isDate(one.lastUsedAt) &&
        typeof one.current === 'boolean'
    )
  )
}
const { data, failure: loadFailure, load } = useAccountRead('/api/account/sessions', isSessions)
// The session this browser had before a long absence is no device any more.
watch(usePushResumed(), () => void load())

const nameOf = ({ device }: Session) => device ?? t('account.devices.unknown')
const rows = computed(() =>
  data.value?.sessions.map((session) => {
    const device = nameOf(session)
    const since = (dateStyle: 'medium' | 'long') =>
      d(new Date(session.signedInAt), { dateStyle, timeStyle: 'short' })
    return {
      session,
      device,
      since: since('medium'),
      used: d(new Date(session.lastUsedAt), { dateStyle: 'medium' }),
      // The same browser can be there twice; a short month is no word to hear.
      label: t(session.expired ? 'account.devices.silenceOne' : 'account.devices.endOne', {
        device,
        date: since('long')
      })
    }
  })
)

const list = useTemplateRef<HTMLElement>('list')
const ending = shallowRef<Session | null>(null)
const ended = shallowRef<Session | null>(null)
const endFailure = shallowRef<{ title: string; why: ApiFailure } | null>(null)

function onRetry() {
  void load()
  focusPage()
}

async function onEnd(session: Session) {
  if (ending.value) return
  ended.value = null
  endFailure.value = null
  ending.value = session
  await end(session)
  ending.value = null
  await nextTick()
  // The button has gone away with its row.
  if (document.activeElement === document.body) list.value?.focus({ preventScroll: true })
}

async function end(session: Session) {
  let failure: typeof endFailure.value = null
  try {
    const body = { accountId, sessionId: session.id }
    await apiSend('POST', '/api/account/sessions/end', { body })
    data.value = { sessions: data.value?.sessions.filter(({ id }) => id !== session.id) ?? [] }
  } catch (error) {
    const title = t(`account.devices.${session.expired ? 'silenceFailed' : 'endFailed'}`)
    failure = { title, why: store.explain(error) }
    if (failure.why.code === 'account_mismatch') {
      // The list would be someone else's.
      endFailure.value = failure
      return
    }
  }
  // The list knows better than an answer that never came.
  await load()
  if (data.value?.sessions.some(({ id }) => id === session.id)) endFailure.value = failure
  else ended.value = session
}

const status = computed(() => {
  const session = ending.value ?? ended.value
  if (!session) return ''
  const what = ending.value
    ? session.expired
      ? 'silencing'
      : 'ending'
    : session.expired
      ? 'silenced'
      : 'ended'
  return t(`account.devices.${what}`, { device: nameOf(session) })
})
</script>

<template>
  <UiCard>
    <template #title>{{ t('account.devices.title') }}</template>
    <div class="flex flex-col gap-3">
      <p>{{ t('account.devices.text') }}</p>
      <AccountFailure v-if="endFailure" :title="endFailure.title" :failure="endFailure.why" />
      <template v-if="loadFailure && !rows">
        <AccountFailure :title="t('account.devices.loadFailed')" :failure="loadFailure" />
        <UiButton class="self-start" @click="onRetry">{{ t('place.error.retry') }}</UiButton>
      </template>
      <div v-else-if="!rows" aria-busy="true">
        <p class="sr-only">{{ t('account.loading') }}</p>
        <UiSkeleton class="h-11 w-full" />
      </div>
      <ul
        v-else
        ref="list"
        tabindex="-1"
        :aria-label="t('account.devices.title')"
        class="flex flex-col divide-y divide-border"
      >
        <li
          v-for="{ session, device, since, used, label } in rows"
          :key="session.id"
          class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-1.5"
        >
          <span class="min-w-0 flex-1 basis-40">
            <span class="font-semibold">{{ device }}</span>
            <span class="block text-sm text-muted">{{
              t('account.devices.since', { date: since })
            }}</span>
            <span v-if="!session.current" class="block text-sm text-muted">{{
              t('account.devices.used', { date: used })
            }}</span>
            <span v-if="session.expired" class="block text-sm">{{
              t('account.devices.expired')
            }}</span>
          </span>
          <UiBadge v-if="session.current" tone="accent">{{ t('account.devices.current') }}</UiBadge>
          <UiButton v-else :aria-label="label" @click="onEnd(session)">{{
            t(session.expired ? 'account.devices.silence' : 'account.devices.end')
          }}</UiButton>
        </li>
      </ul>
      <p role="status" class="text-sm text-muted">{{ status }}</p>
    </div>
  </UiCard>
</template>
