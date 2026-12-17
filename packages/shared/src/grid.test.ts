import { describe, expect, it } from 'vitest'
import { gridKey, roundToGrid } from './grid.js'

describe('roundToGrid', () => {
  it('rounds to the 0.1° forecast grid by default', () => {
    expect(roundToGrid(50.06)).toBe(50.1)
    expect(roundToGrid(19.94)).toBe(19.9)
    expect(roundToGrid(-33.86)).toBe(-33.9)
  })

  it('rounds halves up, also below zero', () => {
    expect(roundToGrid(0.05)).toBe(0.1)
    expect(Object.is(roundToGrid(-0.05), 0)).toBe(true)
    expect(roundToGrid(-0.15)).toBe(-0.1)
  })

  it('never returns -0', () => {
    expect(Object.is(roundToGrid(-0.04), 0)).toBe(true)
  })

  it('rounds to another step', () => {
    expect(roundToGrid(50.12, 0.25)).toBe(50)
    expect(roundToGrid(50.13, 0.25)).toBe(50.25)
  })
})

describe('gridKey', () => {
  it('keeps one decimal place for both coordinates', () => {
    expect(gridKey(50.06, 19.94)).toBe('50.1:19.9')
    expect(gridKey(50, -0.04)).toBe('50.0:0.0')
  })
})
