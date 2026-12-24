<script setup lang="ts">
import { emailProblem, passwordProblem } from '~/utils/account'
import { apiSend } from '~/utils/api'

const { t, locale } = useI18n()
const email = ref('')
const password = ref('')
const state = useAccountForm({
  checks: {
    email: () => emailProblem(email.value, t),
    password: () => passwordProblem(password.value, t)
  },
  send: (signal) => {
    const body = { lang: locale.value, email: email.value, password: password.value }
    return apiSend('POST', '/api/auth/password/sign-in', { body, signal })
  },
  password
})
/** The API does not say that an address waits to be confirmed, or who made the tries. */
const advice = computed(() => {
  const code = state.failure.value?.code
  if (code === 'wrong_credentials') return t('account.signIn.maybeNew')
  return code === 'too_many_attempts' ? t('account.signIn.locked') : ''
})
</script>

<template>
  <AccountForm
    :state="state"
    :failed="t('account.signIn.failed')"
    :submit="t('account.signIn.submit')"
    :busy="t('account.signIn.busy')"
  >
    <template v-if="advice" #advice>{{ advice }}</template>
    <UiField
      v-model="email"
      :label="t('account.field.email')"
      :error="state.errors.value.email"
      type="email"
      name="email"
      autocomplete="username"
      required
    />
    <PasswordField v-model="password" :error="state.errors.value.password" />
    <NuxtLinkLocale to="/account/forgot" class="self-start underline underline-offset-2">{{
      t('account.signIn.forgot')
    }}</NuxtLinkLocale>
  </AccountForm>
</template>
