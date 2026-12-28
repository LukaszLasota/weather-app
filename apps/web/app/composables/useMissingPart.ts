import { type ShallowRef, onErrorCaptured, ref } from 'vue'

/**
 * For a part of the page whose code comes later (a chart, the map), in `box`:
 * whether it could not be had, as without a connection. The page goes on
 * without it, where the error would otherwise take the whole page down.
 */
export function useMissingPart(box: Readonly<ShallowRef<HTMLElement | null>>) {
  const missing = ref(false)
  onErrorCaptured((error) => {
    // Until the code comes the box has no element in it; later errors are others.
    if (box.value?.firstElementChild) return
    console.error(error)
    missing.value = true
    return false
  })
  return missing
}
