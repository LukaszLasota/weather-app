<script setup lang="ts">
import { MAX_NAME_LENGTH } from '@weatherhub/shared'
import { emailProblem, newPasswordProblem, requiredProblem } from '~/utils/account'
import { apiSend } from '~/utils/api'
import { focusPage } from '~/utils/focus'

const { t, locale } = useI18n()
const name = ref('')
const email = ref('')
const password = ref('')
/** Where the mail went. The answer never says whether the address has an account. */
const sentTo = ref('')
const state = useAccountForm(
  {
    name: () => requiredProblem(name.value, t),
    email: () => emailProblem(email.value, t),
    password: () => newPasswordProblem(password.value, t)
  },
  async (signal) => {
    const body = {
      lang: locale.value,
      name: name.value,
      email: email.value,
      password: password.value
    }
    await apiSend('POST', '/api/auth/password/sign-up', { body, signal })
    sentTo.value = email.value
    focusPage()
  }
)

function onAgain() {
  sentTo.value = ''
  focusPage()
}
</script>

<template>
  <AccountPage :title="t('account.signUp.title')" :intro="t('account.signUp.intro')">
    <template v-if="sentTo">
      <UiAlert urgent>
        <template #title>{{ t('account.mail.check') }}</template>
        {{ t('account.signUp.sent', { email: sentTo }) }}
      </UiAlert>
      <p class="text-muted">{{ t('account.mail.missing') }}</p>
      <UiButton class="self-start" @click="onAgain">{{ t('account.mail.again') }}</UiButton>
    </template>
    <AccountForm
      v-else
      :state="state"
      :failed="t('account.signUp.failed')"
      :submit="t('account.signUp.submit')"
      :busy="t('account.signUp.busy')"
    >
      <MailWarning />
      <UiField
        v-model="name"
        :label="t('account.field.name')"
        :error="state.errors.value.name"
        name="name"
        autocomplete="name"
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
