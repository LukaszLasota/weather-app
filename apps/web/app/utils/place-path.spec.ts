import { describe, expect, it } from 'vitest'
import { placePath } from './place-path'

describe('placePath', () => {
  it('puts the place under its language', () => {
    expect(placePath('pl', '3094802-krakow')).toBe('/pl/place/3094802-krakow')
    expect(placePath('en', '@50.06,19.94')).toBe('/en/place/@50.06,19.94')
  })
})
