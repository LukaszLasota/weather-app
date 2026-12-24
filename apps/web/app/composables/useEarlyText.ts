import { type Ref, onBeforeMount } from 'vue'

/**
 * Keeps what someone typed, or the browser filled in, before the prerendered
 * page came alive: hydration would set the box back to the model, still empty.
 */
export function useEarlyText(inputId: string, text: Ref<string>) {
  onBeforeMount(() => {
    const box = document.getElementById(inputId)
    if (box instanceof HTMLInputElement && box.value && !text.value) text.value = box.value
  })
}
