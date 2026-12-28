import { computed, nextTick, onScopeDispose, ref, watch } from 'vue'
import { type Point, scrollSpeed, takePlace, tileAt } from '~/utils/tile-drag'

/** px: a shorter way is a click or a trembling hand. */
const THRESHOLD = 5

/**
 * Dragging a tile by its handle, with a mouse, a finger or a pen. The tile
 * stays in the grid and takes its new place at once; nothing is kept until it
 * is let go. Meanwhile only CSS puts the tiles in order: moving their
 * elements would end the capture of the pointer.
 */
export function useTileDrag(options: {
  /** The element with the tiles, each with `data-tile`. */
  board: () => HTMLElement | null
  /** The tiles as they are kept. */
  keys: () => readonly string[]
  /** What must not change under a drag: the tiles, their order and sizes. */
  layout: () => string
  drop: (key: string, index: number) => void
}) {
  const dragged = ref<string | null>(null)
  const preview = ref<string[] | null>(null)
  /** The place of each tile while one is dragged. */
  const places = computed(
    () => preview.value && new Map(preview.value.map((key, index) => [key, index]))
  )
  /** Ends the drag; the layout kept is shown again. */
  let stop: (() => void) | null = null

  function grab(event: PointerEvent, key: string) {
    if (stop || !event.isPrimary || event.button !== 0) return
    const handle = event.currentTarget as HTMLElement
    const { pointerId, clientX, clientY } = event
    const width = window.innerWidth
    const ends = new AbortController()
    let at: Point = { x: clientX, y: clientY }
    /** The tile the pointer is on. After a change it can be on another one, which does not count. */
    let on: string | null = key
    /** The grid is being laid out in the new order. */
    let moving = false
    let frame = 0
    let time = 0

    const tileUnder = () => {
      const tiles = options.board()?.querySelectorAll<HTMLElement>('[data-tile]') ?? []
      const boxes = [...tiles].map((tile) => {
        const { left, top, right, bottom } = tile.getBoundingClientRect()
        return { key: tile.dataset.tile!, left, top, right, bottom }
      })
      return tileAt(boxes, at)
    }

    async function look() {
      if (moving || !preview.value) return
      const under = tileUnder()
      if (under === null || under === on) return
      on = under
      if (under === key) return
      moving = true
      preview.value = takePlace(preview.value, key, under)
      await nextTick()
      moving = false
      if (stop === end) on = tileUnder() ?? on
    }

    function scroll(now: number) {
      // The first frame can bear a time from just before the drag.
      const passed = Math.min(Math.max(now - time, 0), 50)
      const by = (scrollSpeed(at.y, window.innerHeight) * passed) / 1000
      time = now
      if (by !== 0) {
        window.scrollBy({ top: by, behavior: 'instant' })
        void look()
      }
      frame = requestAnimationFrame(scroll)
    }

    function move(moved: PointerEvent) {
      if (moved.pointerId !== pointerId) return
      at = { x: moved.clientX, y: moved.clientY }
      if (!preview.value) {
        if (Math.hypot(at.x - clientX, at.y - clientY) < THRESHOLD) return
        dragged.value = key
        preview.value = [...options.keys()]
        time = performance.now()
        frame = requestAnimationFrame(scroll)
      }
      void look()
    }

    function up(released: PointerEvent) {
      if (released.pointerId !== pointerId) return
      const index = preview.value?.indexOf(key) ?? -1
      end()
      if (index !== -1) options.drop(key, index)
    }

    function end() {
      stop = null
      ends.abort()
      cancelAnimationFrame(frame)
      dragged.value = null
      preview.value = null
    }

    // Throws when the pointer has gone meanwhile: then there is no drag to end.
    handle.setPointerCapture(pointerId)
    stop = end
    const { signal } = ends
    handle.addEventListener('pointermove', move, { signal })
    handle.addEventListener('pointerup', up, { signal })
    handle.addEventListener('pointercancel', end, { signal })
    handle.addEventListener('lostpointercapture', end, { signal })
    // A second finger.
    window.addEventListener(
      'pointerdown',
      (other) => {
        if (other.pointerId !== pointerId) end()
      },
      { signal, capture: true }
    )
    window.addEventListener(
      'keydown',
      (pressed) => {
        if (pressed.key !== 'Escape') return
        pressed.preventDefault()
        end()
      },
      { signal, capture: true }
    )
    // Only the width lays the grid out anew: a phone's address bar changes the height.
    window.addEventListener('resize', () => window.innerWidth !== width && end(), { signal })
    document.addEventListener('visibilitychange', () => document.hidden && end(), { signal })
  }

  // Changed in another tab or on another device: what was dragged is out of date.
  watch(options.layout, () => stop?.(), { flush: 'sync' })
  onScopeDispose(() => stop?.())

  return { dragged, places, grab }
}
