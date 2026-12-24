<script setup lang="ts">
import { SIGN_IN_ERRORS, SIGN_IN_PROVIDERS, type SignInError } from '@weatherhub/shared'
import { PROVIDER_NAMES } from '~/composables/useSignIn'
import { useAccountStore } from '~/stores/account'
import { accountFailureText } from '~/utils/account'
import { focusPage } from '~/utils/focus'

const { t } = useI18n()
const route = useRoute()
const store = useAccountStore()
const { options, failure, load } = useSignInOptions()
const { leavingFor, startFailure, start } = useSignIn()
const passwordTitle = useId()
// The prerendered page knows neither the address's query nor the visitor.
const hydrated = useHydrated()

const providers = computed(() => SIGN_IN_PROVIDERS.filter((name) => options.value?.[name]))
const withPassword = computed(() => options.value?.password === true)

/** Why the provider sent the person back, but for a newer failure of this page. */
const returnError = computed<SignInError | null>(() => {
  if (!hydrated.value || startFailure.value) return null
  return SIGN_IN_ERRORS.find((code) => code === route.query.error) ?? null
})

function onRetry() {
  void load()
  focusPage()
}
</script>

<template>
  <AccountPage :title="t('account.signIn.title')" :intro="t('account.signIn.intro')">
    <UiAlert v-if="returnError" :tone="returnError === 'cancelled' ? 'info' : 'error'" urgent>
      {{ t(`account.signInError.${returnError}`) }}
    </UiAlert>
    <UiAlert v-if="startFailure" tone="error">
      <template #title>{{ t('account.signIn.startFailed') }}</template>
      {{ accountFailureText(startFailure, t) }}
    </UiAlert>

    <p v-if="store.account">
      {{ t('account.signIn.already', { name: store.account.name }) }}
      <NuxtLinkLocale to="/account" class="underline underline-offset-2">{{
        t('account.signIn.toAccount')
      }}</NuxtLinkLocale>
    </p>

    <div class="flex flex-col gap-3" :aria-busy="!options && !failure">
      <UiAlert v-if="failure" tone="error">
        <template #title>{{ t('account.signIn.optionsFailed') }}</template>
        <div class="flex flex-col items-start gap-3">
          <p>{{ accountFailureText(failure, t) }}</p>
          <UiButton @click="onRetry">{{ t('place.error.retry') }}</UiButton>
        </div>
      </UiAlert>
      <template v-else-if="!options">
        <p class="sr-only">{{ t('account.loading') }}</p>
        <UiSkeleton v-for="name in SIGN_IN_PROVIDERS" :key="name" class="h-11 w-full" />
      </template>
      <UiAlert v-else-if="providers.length === 0 && !withPassword" tone="warning" urgent>
        {{ t('account.signIn.noneNow') }}
      </UiAlert>
      <template v-else>
        <UiButton v-for="name in providers" :key="name" @click="start(name)">
          <ProviderLogo :provider="name" />
          {{ t('account.signIn.with', { provider: PROVIDER_NAMES[name] }) }}
        </UiButton>
      </template>
      <p role="status" class="min-h-lh text-sm text-muted">
        {{
          leavingFor ? t('account.signIn.leaving', { provider: PROVIDER_NAMES[leavingFor] }) : ''
        }}
      </p>
    </div>

    <section v-if="withPassword" class="flex flex-col gap-4" :aria-labelledby="passwordTitle">
      <h2 :id="passwordTitle" class="text-lead font-semibold">
        {{ t('account.signIn.withPassword') }}
      </h2>
      <PasswordSignIn />
      <p>
        {{ t('account.signIn.noAccount') }}
        <NuxtLinkLocale to="/account/sign-up" class="underline underline-offset-2">{{
          t('account.signUp.title')
        }}</NuxtLinkLocale>
      </p>
    </section>

    <PrivacyNote />
  </AccountPage>
</template>
