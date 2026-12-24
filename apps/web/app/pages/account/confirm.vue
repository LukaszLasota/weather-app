<script setup lang="ts">
import { emailInToken, passwordProblem } from '~/utils/account'
import { apiSend } from '~/utils/api'

const { t } = useI18n()
const token = useMailToken()
const hydrated = useHydrated()
const email = computed(() => token.value && emailInToken(token.value))
const password = ref('')
const state = useAccountForm({
  checks: { password: () => passwordProblem(password.value, t) },
  send: (signal) => {
    const body = { token: token.value, password: password.value }
    return apiSend('POST', '/api/auth/password/confirm', { body, signal })
  },
  password
})
// A second link in the same tab.
watch(token, state.reset)
</script>

<template>
  <AccountPage :title="t('account.confirm.title')" :intro="t('account.confirm.intro')">
    <AccountForm
      v-if="token"
      :state="state"
      :failed="t('account.confirm.failed')"
      :submit="t('account.confirm.submit')"
      :busy="t('account.signIn.busy')"
    >
      <template v-if="state.failure.value?.code === 'wrong_credentials'" #advice>{{
        t('account.confirm.otherPassword')
      }}</template>
      <p v-if="email">{{ t('account.confirm.address', { email }) }}</p>
      <!-- Tells a password manager which password to fill in. -->
      <input v-if="email" :value="email" type="email" autocomplete="username" readonly hidden />
      <PasswordField v-model="password" :error="state.errors.value.password" />
      <NuxtLinkLocale to="/account/forgot" class="self-start underline underline-offset-2">{{
        t('account.signIn.forgot')
      }}</NuxtLinkLocale>
    </AccountForm>
    <UiAlert v-else-if="hydrated" tone="warning" urgent>{{ t('account.mail.noToken') }}</UiAlert>
    <p>{{ t('account.confirm.otherwise') }}</p>
    <NuxtLinkLocale to="/account/sign-in" class="self-start underline underline-offset-2">{{
      t('account.toSignIn')
    }}</NuxtLinkLocale>
    <NuxtLinkLocale to="/account/sign-up" class="self-start underline underline-offset-2">{{
      t('account.signUp.title')
    }}</NuxtLinkLocale>
  </AccountPage>
</template>
