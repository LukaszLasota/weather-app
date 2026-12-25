<script setup lang="ts">
// A trap for programs that fill in every field they find: people neither see
// it nor get to it, also with a keyboard or a screen reader. The API drops a
// form that has anything here.
//
// No browser or password manager may fill it in for a person: the name means
// nothing to them, the attributes ask them to leave it alone, it stands first
// in a form (a name to sign in with is looked for right before the password),
// and what is in it before the page comes alive is dropped (no useEarlyText).
const value = defineModel<string>({ required: true })

const { t } = useI18n()
const id = useId()
</script>

<template>
  <div class="sr-only" aria-hidden="true">
    <label :for="id">{{ t('account.field.trap') }}</label>
    <input
      :id="id"
      v-model="value"
      type="text"
      name="remarks"
      tabindex="-1"
      autocomplete="off"
      data-1p-ignore
      data-bwignore
      data-form-type="other"
      data-lpignore="true"
      data-protonpass-ignore="true"
    />
  </div>
</template>
