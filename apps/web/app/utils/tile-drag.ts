// Where a dragged tile goes: only numbers here, the page is in useTileDrag.

export interface Box {
  key: string
  left: number
  top: number
  right: number
  bottom: number
}
export interface Point {
  x: number
  y: number
}

/** The tile at a point; null in a gap or outside. */
export const tileAt = (boxes: readonly Box[], { x, y }: Point): string | null =>
  boxes.find(({ left, top, right, bottom }) => x >= left && x < right && y >= top && y < bottom)
    ?.key ?? null

/** The order with one tile in the place of another, which makes room for it. */
export function takePlace(order: readonly string[], key: string, of: string): string[] {
  const to = order.indexOf(of)
  const rest = order.filter((other) => other !== key)
  return rest.toSpliced(to, 0, key)
}

/** How near (px) to the top or the bottom of the screen the page begins to scroll. */
const EDGE = 72
/** px per second: at the start of that strip, and at the very edge or past it. */
const SLOW = 180
const FAST = 1200

/** How fast the page scrolls, in px per second; up is negative. */
export function scrollSpeed(y: number, height: number): number {
  // On a very low screen the two strips must not meet.
  const edge = Math.min(EDGE, height / 4)
  const speed = (inside: number) => SLOW + (FAST - SLOW) * Math.min(1, inside / edge)
  if (y < edge) return -speed(edge - y)
  if (y > height - edge) return speed(y - (height - edge))
  return 0
}
