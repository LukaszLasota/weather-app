<script setup lang="ts">
import { newPasswordProblem } from '~/utils/account'
import { apiSend } from '~/utils/api'
import { focusPage } from '~/utils/focus'

const { t } = useI18n()
const token = useMailToken()
const hydrated = useHydrated()
const password = ref('')
const done = ref(false)
const state = useAccountForm(
  { password: () => newPasswordProblem(password.value, t) },
  async (signal) => {
    const body = { token: token.value, password: password.value }
    await apiSend('POST', '/api/auth/password/reset', { body, signal })
    done.value = true
    focusPage()
  }
)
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
