<script setup lang="ts">
import {
  type Account,
  SIGN_IN_PROVIDERS,
  type SignInMethods,
  type SignInProvider
} from '@weatherhub/shared'
import { PROVIDER_NAMES } from '~/composables/useSignIn'
import { useAccountStore } from '~/stores/account'
import { ApiFailure, apiGet, apiSend } from '~/utils/api'
import { focusPage } from '~/utils/focus'

// The ways to sign in to this account. Read from the API each time: neither
// the address someone comes back to nor another tab says what is linked.
const { account } = defineProps<{ account: Account }>()
const { t, d, locale } = useI18n()
const store = useAccountStore()
const { options, failure: optionsFailure, load: loadOptions } = useSignInOptions()
const { leavingFor, startFailure, link } = useSignIn()

const methods = shallowRef<SignInMethods['methods'] | null>(null)
const loadFailure = shallowRef<ApiFailure | null>(null)
/** Something of the list is missing. */
const incomplete = computed(
  () => (methods.value ? null : loadFailure.value) ?? optionsFailure.value
)
const removing = ref<SignInProvider | null>(null)
const removed = ref<SignInProvider | null>(null)
const removeFailure = shallowRef<ApiFailure | null>(null)

const isMethods = (value: unknown): value is SignInMethods => {
  const { methods } = (value ?? {}) as Partial<SignInMethods>
  return (
    Array.isArray(methods) &&
    methods.every(
      (one) => typeof one?.method === 'string' && !Number.isNaN(Date.parse(one.addedAt))
    )
  )
}

async function load() {
  loadFailure.value = null
  try {
    const body = await apiGet<unknown>('/api/account/sign-in-methods', {})
    if (!isMethods(body)) throw new ApiFailure('unknown')
    methods.value = body.methods
  } catch (error) {
    loadFailure.value = store.explain(error)
  }
}
onMounted(load)

function onRetry() {
  if (!methods.value) void load()
  if (optionsFailure.value) void loadOptions()
  focusPage()
}

const rows = computed(() =>
  SIGN_IN_PROVIDERS.map((provider) => {
    const addedAt = methods.value?.find(({ method }) => method === provider)?.addedAt
    return { provider, name: PROVIDER_NAMES[provider], addedAt }
  }).filter(({ provider, addedAt }) => addedAt || options.value?.[provider])
)
const only = computed(() => methods.value?.length === 1)

const passwordSetAt = computed(
  () => methods.value?.find(({ method }) => method === 'password')?.addedAt
)
/** The link for a new password: on its way, sent, or why not. */
const passwordLink = ref<'none' | 'sending' | 'sent'>('none')
const linkFailure = shallowRef<ApiFailure | null>(null)
const waiting = computed(
  () => !!removing.value || !!leavingFor.value || passwordLink.value === 'sending'
)

/** Forgets how the last change went. */
function clear() {
  removed.value = null
  removeFailure.value = null
  linkFailure.value = null
  passwordLink.value = 'none'
}

/** Also for the first password: the link shows that the address is still theirs. */
async function onPassword() {
  if (waiting.value) return
  clear()
  startFailure.value = null
  passwordLink.value = 'sending'
  try {
    const body = { lang: locale.value, email: account.email }
    await apiSend('POST', '/api/auth/password/forgot', { body })
    passwordLink.value = 'sent'
  } catch (error) {
    linkFailure.value = store.explain(error)
    passwordLink.value = 'none'
  }
}

async function onClick(provider: SignInProvider, linked: boolean) {
  if (waiting.value) return
  clear()
  if (!linked) return link(provider, account.id)
  startFailure.value = null
  removing.value = provider
  await remove(provider)
  removing.value = null
}

async function remove(provider: SignInProvider) {
  let why: ApiFailure | null = null
  try {
    const query = { accountId: account.id }
    await apiSend('DELETE', `/api/account/sign-in-methods/${provider}`, { query })
    methods.value = methods.value?.filter(({ method }) => method !== provider) ?? null
  } catch (error) {
    why = store.explain(error)
    if (why.code === 'account_mismatch') {
      // The list would be someone else's.
      removeFailure.value = why
      return
    }
  }
  // The list knows better than an answer that never came.
  await load()
  if (methods.value?.some(({ method }) => method === provider)) removeFailure.value = why
  else removed.value = provider
}

const status = computed(() => {
  if (leavingFor.value)
    return t('account.signIn.leaving', { provider: PROVIDER_NAMES[leavingFor.value] })
  if (removing.value)
    return t('account.methods.removing', { provider: PROVIDER_NAMES[removing.value] })
  if (passwordLink.value === 'sending') return t('account.methods.passwordSending')
  if (passwordLink.value === 'sent')
    return t('account.methods.passwordSent', { email: account.email })
  if (removed.value)
    return t('account.methods.removed', { provider: PROVIDER_NAMES[removed.value] })
  return ''
})
</script>

<template>
  <UiCard>
    <template #title>{{ t('account.methods.title') }}</template>
    <div class="flex flex-col gap-3">
      <AccountFailure
        v-if="startFailure"
        :title="t('account.methods.linkFailed')"
        :failure="startFailure"
      />
      <AccountFailure
        v-if="removeFailure"
        :title="t('account.methods.removeFailed')"
        :failure="removeFailure"
      />
      <AccountFailure
        v-if="linkFailure"
        :title="t('account.methods.passwordFailed')"
        :failure="linkFailure"
      />
      <template v-if="incomplete">
        <AccountFailure :title="t('account.methods.loadFailed')" :failure="incomplete" />
        <UiButton class="self-start" @click="onRetry">{{ t('place.error.retry') }}</UiButton>
      </template>
      <div v-if="!methods && !loadFailure" aria-busy="true">
        <p class="sr-only">{{ t('account.loading') }}</p>
        <UiSkeleton class="h-11 w-full" />
      </div>
      <ul v-if="methods" class="flex flex-col divide-y divide-border">
        <li
          v-for="{ provider, name, addedAt } in rows"
          :key="provider"
          class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-1.5"
        >
          <span class="flex min-w-0 flex-1 basis-40 items-center gap-3">
            <ProviderLogo :provider="provider" />
            <span class="min-w-0">
              <span class="font-semibold">{{ name }}</span>
              <span class="block text-sm text-muted">{{
                addedAt
                  ? t('account.methods.since', {
                      date: d(new Date(addedAt), { dateStyle: 'long' })
                    })
                  : t('account.methods.notLinked')
              }}</span>
            </span>
          </span>
          <span v-if="addedAt && only" class="text-sm text-muted">{{
            t('account.methods.only')
          }}</span>
          <!-- One button for both, so that focus stays where it was. -->
          <UiButton
            v-else
            :aria-label="
              t(addedAt ? 'account.methods.removeOne' : 'account.methods.linkOne', {
                provider: name
              })
            "
            @click="onClick(provider, addedAt !== undefined)"
            >{{ t(addedAt ? 'account.methods.remove' : 'account.methods.link') }}</UiButton
          >
        </li>
        <li
          v-if="passwordSetAt || options?.password"
          class="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 py-1.5"
        >
          <span class="flex min-w-0 flex-1 basis-40 items-center gap-3">
            <ProviderLogo provider="password" />
            <span class="min-w-0">
              <span class="font-semibold">{{ t('account.methods.password') }}</span>
              <span class="block text-sm text-muted">{{
                passwordSetAt
                  ? t('account.methods.passwordSince', {
                      date: d(new Date(passwordSetAt), { dateStyle: 'long' })
                    })
                  : t('account.methods.noPassword')
              }}</span>
            </span>
          </span>
          <UiButton v-if="options?.password" @click="onPassword">{{
            t(passwordSetAt ? 'account.methods.changePassword' : 'account.methods.setPassword')
          }}</UiButton>
        </li>
      </ul>
      <p role="status" class="text-sm text-muted">{{ status }}</p>
    </div>
  </UiCard>
</template>
