<script setup lang="ts">
import { useMissingPart } from '~/composables/useMissingPart'

// Around the map, whose code comes after the page: tells when it does not.
const emit = defineEmits<{ missing: [] }>()
const missing = useMissingPart()
watch(missing, () => emit('missing'))
</script>

<template>
  <div class="size-full"><slot v-if="!missing" /></div>
</template>
