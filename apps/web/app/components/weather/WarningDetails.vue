<script setup lang="ts">
// One warning of IMGW's: a line with its name and hours, the rest inside.
// The colours come with the class; the default slot is the line, `more` the rest.
</script>

<template>
  <details class="group rounded-lg border">
    <summary
      class="-my-px flex min-h-warning cursor-pointer list-none items-center gap-3 px-4 py-2 [&::-webkit-details-marker]:hidden"
    >
      <WarningIcon />
      <span class="flex min-w-0 grow flex-wrap gap-x-2 wrap-anywhere"><slot /></span>
      <svg
        width="16"
        height="16"
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
        class="shrink-0 group-open:rotate-180"
      >
        <path
          d="m5 9 7 7 7-7"
          stroke="currentColor"
          stroke-width="2.5"
          stroke-linecap="round"
          stroke-linejoin="round"
        />
      </svg>
    </summary>
    <div class="flex max-w-reading flex-col gap-2 px-4 pb-4"><slot name="more" /></div>
  </details>
</template>
