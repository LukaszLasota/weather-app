<script setup lang="ts">
import { emailProblem } from '~/utils/account'
import { apiSend } from '~/utils/api'

const { t, locale } = useI18n()
const email = ref('')
/** Where the mail went, if that address has an account: the answer does not say. */
const sentTo = ref('')
const state = useAccountForm({
  checks: { email: () => emailProblem(email.value, t) },
  send: (signal) => {
    const body = { lang: locale.value, email: email.value }
    return apiSend('POST', '/api/auth/password/forgot', { body, signal })
  },
  done: () => (sentTo.value = email.value)
})
</script>

<template>
  <AccountPage :title="t('account.forgot.title')" :intro="t('account.forgot.intro')">
    <MailSent v-if="sentTo" @again="sentTo = ''">{{
      t('account.forgot.sent', { email: sentTo })
    }}</MailSent>
    <AccountForm
      v-else
      :state="state"
      :failed="t('account.forgot.failed')"
      :submit="t('account.forgot.submit')"
      :busy="t('account.forgot.busy')"
    >
      <MailWarning />
      <UiField
        v-model="email"
        :label="t('account.field.email')"
        :error="state.errors.value.email"
        type="email"
        name="email"
        autocomplete="username"
        required
      />
    </AccountForm>
    <NuxtLinkLocale to="/account/sign-in" class="self-start underline underline-offset-2">{{
      t('account.toSignIn')
    }}</NuxtLinkLocale>
  </AccountPage>
</template>
