<script setup lang="ts">
import { MAX_NAME_LENGTH } from '@weatherhub/shared'
import { emailProblem, newPasswordProblem, requiredProblem } from '~/utils/account'
import { apiSend } from '~/utils/api'

const { t, locale } = useI18n()
const name = ref('')
const email = ref('')
const password = ref('')
const website = ref('')
/** Where the mail went. The answer never says whether the address has an account. */
const sentTo = ref('')
const state = useAccountForm({
  checks: {
    name: () => requiredProblem(name.value, t),
    email: () => emailProblem(email.value, t),
    password: () => newPasswordProblem(password.value, t)
  },
  send: (signal) => {
    const body = {
      lang: locale.value,
      name: name.value,
      email: email.value,
      password: password.value,
      website: website.value
    }
    return apiSend('POST', '/api/auth/password/sign-up', { body, signal })
  },
  done: () => {
    sentTo.value = email.value
    // Should a browser have filled it in for a person, their next try works.
    website.value = ''
  },
  password
})
</script>

<template>
  <AccountPage :title="t('account.signUp.title')" :intro="t('account.signUp.intro')">
    <MailSent v-if="sentTo" @again="sentTo = ''">{{
      t('account.signUp.sent', { email: sentTo })
    }}</MailSent>
    <AccountForm
      v-else
      :state="state"
      :failed="t('account.signUp.failed')"
      :submit="t('account.signUp.submit')"
      :busy="t('account.signUp.busy')"
    >
      <MailWarning sign-up />
      <TrapField v-model="website" />
      <UiField
        v-model="name"
        :label="t('account.field.name')"
        :error="state.errors.value.name"
        name="name"
        autocomplete="name"
        required
        :maxlength="MAX_NAME_LENGTH"
      />
      <UiField
        v-model="email"
        :label="t('account.field.email')"
        :hint="t('account.signUp.emailHint')"
        :error="state.errors.value.email"
        type="email"
        name="email"
        autocomplete="username"
        required
      />
      <PasswordField v-model="password" fresh :error="state.errors.value.password" />
    </AccountForm>
    <p>
      {{ t('account.signUp.have') }}
      <NuxtLinkLocale to="/account/sign-in" class="underline underline-offset-2">{{
        t('account.button.signIn')
      }}</NuxtLinkLocale>
    </p>
    <PrivacyNote />
  </AccountPage>
</template>
