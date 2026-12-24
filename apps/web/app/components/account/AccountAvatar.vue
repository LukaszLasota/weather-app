<script setup lang="ts">
import type { Account } from '@weatherhub/shared'
import { initials } from '~/utils/account'

// The account's photo, or initials: without one, and when it does not load.
// Decoration: what it stands for is named beside it or by the link it is in.
const { account } = defineProps<{ account: Pick<Account, 'name' | 'email' | 'image'> }>()

const broken = ref(false)
watch(
  () => account.image,
  () => (broken.value = false)
)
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
    aria-hidden="true"
    class="flex size-full items-center justify-center rounded-full bg-accent-soft font-semibold text-accent"
    >{{ initials(account) }}</span
  >
</template>
