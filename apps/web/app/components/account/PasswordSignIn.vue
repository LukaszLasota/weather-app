<script setup lang="ts">
import { emailProblem, requiredProblem } from '~/utils/account'
import { apiSend } from '~/utils/api'

const { t, locale } = useI18n()
const toAccount = useAccountEntrance()
const email = ref('')
const password = ref('')
const state = useAccountForm(
  { email: () => emailProblem(email.value, t), password: () => requiredProblem(password.value, t) },
  async (signal) => {
    const body = { lang: locale.value, email: email.value, password: password.value }
    await apiSend('POST', '/api/auth/password/sign-in', { body, signal })
    await toAccount()
  }
)
</script>

<template>
  <AccountForm
    :state="state"
    :failed="t('account.signIn.failed')"
    :submit="t('account.signIn.submit')"
    :busy="t('account.signIn.busy')"
  >
    <!-- The API does not say that an address waits to be confirmed. -->
    <template v-if="state.failure.value?.code === 'wrong_credentials'" #advice>{{
      t('account.signIn.maybeNew')
    }}</template>
    <UiField
      v-model="email"
      :label="t('account.field.email')"
      :error="state.errors.value.email"
      type="email"
      name="email"
      autocomplete="username"
    />
    <PasswordField v-model="password" :error="state.errors.value.password" />
    <NuxtLinkLocale to="/account/forgot" class="self-start underline underline-offset-2">{{
      t('account.signIn.forgot')
    }}</NuxtLinkLocale>
  </AccountForm>
</template>
