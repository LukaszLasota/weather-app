import { onErrorCaptured, ref } from 'vue'

/** What Vue says about an error of a component whose code comes later: in development, and in a build. */
const NO_CODE = /^async component loader$|#runtime-13$/

/**
 * For the parts of this component whose code comes later (a chart, the map):
 * whether it could not be had, as without a connection. The page goes on
 * without it, where the error would otherwise take the whole page down.
 */
export function useMissingPart() {
  const missing = ref(false)
  onErrorCaptured((error, _, info) => {
    if (!NO_CODE.test(info)) return
    console.error(error)
    missing.value = true
    return false
  })
  return missing
}
