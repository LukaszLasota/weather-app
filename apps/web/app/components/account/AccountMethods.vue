<script setup lang="ts">
import { SIGN_IN_PROVIDERS, type SignInMethods, type SignInProvider } from '@weatherhub/shared'
import { PROVIDER_NAMES } from '~/composables/useSignIn'
import { useAccountStore } from '~/stores/account'
import { ApiFailure, apiGet, apiSend } from '~/utils/api'
import { focusPage } from '~/utils/focus'

// The ways to sign in to this account. Read from the API each time: neither
// the address someone comes back to nor another tab says what is linked.
const { accountId } = defineProps<{ accountId: string }>()
const { t, d } = useI18n()
const account = useAccountStore()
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
    loadFailure.value = account.explain(error)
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

async function onClick(provider: SignInProvider, linked: boolean) {
  if (removing.value || leavingFor.value) return
  removed.value = null
  removeFailure.value = null
  if (!linked) return link(provider, accountId)
  startFailure.value = null
  removing.value = provider
  await remove(provider)
  removing.value = null
}

async function remove(provider: SignInProvider) {
  let why: ApiFailure | null = null
  try {
    const query = { accountId }
    await apiSend('DELETE', `/api/account/sign-in-methods/${provider}`, { query })
    methods.value = methods.value?.filter(({ method }) => method !== provider) ?? null
  } catch (error) {
    why = account.explain(error)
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
      </ul>
      <p role="status" class="text-sm text-muted">{{ status }}</p>
    </div>
  </UiCard>
</template>
