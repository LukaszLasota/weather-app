<script setup lang="ts">
import { emailProblem } from '~/utils/account'
import { apiSend } from '~/utils/api'
import { focusPage } from '~/utils/focus'

const { t, locale } = useI18n()
const email = ref('')
/** Where the mail went, if that address has an account: the answer does not say. */
const sentTo = ref('')
const state = useAccountForm({ email: () => emailProblem(email.value, t) }, async (signal) => {
  const body = { lang: locale.value, email: email.value }
  await apiSend('POST', '/api/auth/password/forgot', { body, signal })
  sentTo.value = email.value
  focusPage()
})

function onAgain() {
  sentTo.value = ''
  focusPage()
}
</script>

<template>
  <AccountPage :title="t('account.forgot.title')" :intro="t('account.forgot.intro')">
    <template v-if="sentTo">
      <UiAlert urgent>
        <template #title>{{ t('account.mail.check') }}</template>
        {{ t('account.forgot.sent', { email: sentTo }) }}
      </UiAlert>
      <p class="text-muted">{{ t('account.mail.missing') }}</p>
      <UiButton class="self-start" @click="onAgain">{{ t('account.mail.again') }}</UiButton>
    </template>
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
      />
    </AccountForm>
    <NuxtLinkLocale to="/account/sign-in" class="self-start underline underline-offset-2">{{
      t('account.toSignIn')
    }}</NuxtLinkLocale>
  </AccountPage>
</template>
