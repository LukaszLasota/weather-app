<script setup lang="ts">
import { PASSWORD_LENGTH } from '@weatherhub/shared'
import type { ComponentPublicInstance } from 'vue'

// `fresh`: a password being chosen, not one the person has already.
const {
  label = '',
  fresh = false,
  error = ''
} = defineProps<{ label?: string; fresh?: boolean; error?: string }>()
const password = defineModel<string>({ required: true })
const { t } = useI18n()
const shown = ref(false)
const hide = () => (shown.value = false)
const button = useTemplateRef<ComponentPublicInstance>('button')
// Browsers remember what is sent as plain text, and offer it to the next person.
onMounted(() => {
  const element = button.value?.$el as HTMLButtonElement | undefined
  element?.form?.addEventListener('submit', hide)
})
usePageShownAgain(hide)
</script>

<template>
  <UiField
    v-model="password"
    :label="label || t('account.field.password')"
    :hint="fresh ? t('account.field.passwordHint', { min: PASSWORD_LENGTH.min }) : ''"
    :error="error"
    :type="shown ? 'text' : 'password'"
    :autocomplete="fresh ? 'new-password' : 'current-password'"
    name="password"
    autocapitalize="none"
    spellcheck="false"
    required
  >
    <UiButton
      ref="button"
      :aria-label="t(shown ? 'account.field.hidePassword' : 'account.field.showPassword')"
      @click="shown = !shown"
      >{{ t(shown ? 'account.field.hide' : 'account.field.show') }}</UiButton
    >
  </UiField>
</template>
