<script setup lang="ts">
import type { AccountFormState } from '~/composables/useAccountForm'

// The form around the fields: what went wrong, the button and what it does.
const { state } = defineProps<{
  state: AccountFormState
  /** Above the reason why it did not work. */
  failed: string
  submit: string
  busy: string
}>()
const form = useTemplateRef<HTMLFormElement>('form')
// Until then the browser itself would send the form. Without a button that
// works, Enter does nothing either; and should it be sent after all, `post`
// keeps the password out of the address.
const hydrated = useHydrated()

async function onSubmit() {
  if (await state.submit()) return
  // The first field to correct, or nothing: a failure is read out by itself.
  await nextTick()
  form.value?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus()
}
</script>

<template>
  <!-- Our own messages, in the language of the page, instead of the browser's. -->
  <form ref="form" method="post" novalidate class="flex flex-col gap-4" @submit.prevent="onSubmit">
    <AccountFailure v-if="state.failure.value" :title="failed" :failure="state.failure.value">
      <slot name="advice" />
    </AccountFailure>
    <slot />
    <UiButton type="submit" variant="primary" :disabled="!hydrated">{{ submit }}</UiButton>
    <p role="status" class="min-h-lh text-sm text-muted">{{ state.busy.value ? busy : '' }}</p>
  </form>
</template>
