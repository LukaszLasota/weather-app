import { describe, expect, it } from 'vitest'
import { type Box, scrollSpeed, takePlace, tileAt } from './tile-drag'

const box = (key: string, left: number, top: number, width = 100, height = 100): Box => ({
  key,
  left,
  top,
  right: left + width,
  bottom: top + height
})

describe('tileAt', () => {
  const boxes = [box('a', 0, 0), box('b', 110, 0, 200), box('c', 0, 110)]
  it.each([
    [{ x: 0, y: 0 }, 'a'],
    [{ x: 99, y: 99 }, 'a'],
    [{ x: 300, y: 50 }, 'b'],
    [{ x: 5, y: 209 }, 'c'],
    // In a gap, at the far edge of a tile, and outside.
    [{ x: 105, y: 50 }, null],
    [{ x: 100, y: 50 }, null],
    [{ x: 50, y: 500 }, null],
    [{ x: -1, y: 5 }, null]
  ])('%j is on %s', (point, key) => expect(tileAt(boxes, point)).toBe(key))
})

describe('takePlace', () => {
  it.each([
    ['a', 'c', 'bcad'],
    ['a', 'd', 'bcda'],
    ['d', 'a', 'dabc'],
    ['c', 'b', 'acbd'],
    ['b', 'b', 'abcd']
  ])('%s in the place of %s', (key, of, order) =>
    expect(takePlace(['a', 'b', 'c', 'd'], key, of).join('')).toBe(order)
  )
})

describe('scrollSpeed', () => {
  it('is none in the middle and grows towards an edge, up or down', () => {
    expect(scrollSpeed(400, 800)).toBe(0)
    expect(scrollSpeed(72, 800)).toBe(0)
    expect(scrollSpeed(728, 800)).toBe(0)
    expect(scrollSpeed(60, 800)).toBeLessThan(0)
    expect(scrollSpeed(10, 800)).toBeLessThan(scrollSpeed(60, 800))
    expect(scrollSpeed(790, 800)).toBeCloseTo(-scrollSpeed(10, 800))
  })

  it('is the highest at the edge and past it', () => {
    expect(scrollSpeed(0, 800)).toBe(-1200)
    expect(scrollSpeed(-500, 800)).toBe(-1200)
    expect(scrollSpeed(1300, 800)).toBe(1200)
  })

  it('leaves the middle of a very low screen still', () => {
    expect(scrollSpeed(50, 100)).toBe(0)
  })
})
