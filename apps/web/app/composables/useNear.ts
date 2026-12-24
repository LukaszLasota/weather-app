import { onBeforeUnmount, onMounted, ref, type Ref } from 'vue'

/** How far below (or above) the screen something counts as near. */
const MARGIN_PX = 300

/** Turns true once the element comes near the screen, and stays so. */
export function useNear(element: Readonly<Ref<HTMLElement | null>>) {
  const near = ref(false)
  let observer: IntersectionObserver | undefined
  onMounted(() => {
    if (!element.value || !('IntersectionObserver' in window)) {
      near.value = true
      return
    }
    observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return
        near.value = true
        observer?.disconnect()
      },
      { rootMargin: `${MARGIN_PX}px 0px` }
    )
    observer.observe(element.value)
  })
  onBeforeUnmount(() => observer?.disconnect())
  return near
}
