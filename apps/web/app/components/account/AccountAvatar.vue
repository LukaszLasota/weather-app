<script setup lang="ts">
import type { Account } from '@weatherhub/shared'
import { initials } from '~/utils/account'

// The account's photo, or initials: without one, and when it does not load.
// Decoration, as the name stands beside it. `readable` is for a button with no
// other text to see: its name must have what it shows (WCAG 2.5.3).
const { account, readable = false } = defineProps<{
  account: Pick<Account, 'name' | 'email' | 'image'>
  readable?: boolean
}>()

const broken = ref(false)
</script>

<template>
  <img
    v-if="account.image && !broken"
    :src="account.image"
    alt=""
    class="size-full rounded-full object-cover"
    @error="broken = true"
  />
  <span
    v-else
    :aria-hidden="readable ? undefined : true"
    class="flex size-full items-center justify-center rounded-full bg-accent-soft font-semibold text-accent"
    >{{ initials(account) }}</span
  >
</template>
