<script setup lang="ts">
import { useAccountStore } from '~/stores/account'
import { newPasswordProblem } from '~/utils/account'
import { apiSend } from '~/utils/api'
import { focusPage } from '~/utils/focus'

const { t, locale } = useI18n()
const store = useAccountStore()
const token = useMailToken()
const hydrated = useHydrated()
const password = ref('')
const done = ref(false)
const state = useAccountForm({
  checks: { password: () => newPasswordProblem(password.value, t) },
  send: (signal) => {
    const body = { lang: locale.value, token: token.value, password: password.value }
    return apiSend('POST', '/api/auth/password/reset', { body, signal })
  },
  done: () => {
    done.value = true
    focusPage()
    // The change has signed out every device, so maybe this one.
    if (store.signedIn) void store.load()
  },
  password
})
// A second link in the same tab.
watch(token, () => {
  done.value = false
  state.reset()
})
</script>

<template>
  <AccountPage :title="t('account.newPassword.title')" :intro="t('account.newPassword.intro')">
    <UiAlert v-if="done" urgent>{{ t('account.newPassword.done') }}</UiAlert>
    <AccountForm
      v-else-if="token"
      :state="state"
      :failed="t('account.newPassword.failed')"
      :submit="t('account.newPassword.submit')"
      :busy="t('account.newPassword.busy')"
    >
      <PasswordField
        v-model="password"
        :label="t('account.newPassword.title')"
        fresh
        :error="state.errors.value.password"
      />
    </AccountForm>
    <UiAlert v-else-if="hydrated" tone="warning" urgent>{{ t('account.mail.noToken') }}</UiAlert>
    <div class="flex flex-col items-start gap-2">
      <NuxtLinkLocale to="/account/sign-in" class="underline underline-offset-2">{{
        t('account.toSignIn')
      }}</NuxtLinkLocale>
      <NuxtLinkLocale v-if="!done" to="/account/forgot" class="underline underline-offset-2">{{
        t('account.newPassword.another')
      }}</NuxtLinkLocale>
    </div>
  </AccountPage>
</template>
