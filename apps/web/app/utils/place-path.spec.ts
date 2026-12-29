import { describe, expect, it } from 'vitest'
import { climatePath, placePath, plannerPath } from './place-path'

describe('placePath', () => {
  it('puts the place under its language', () => {
    expect(placePath('pl', '3094802-krakow')).toBe('/pl/place/3094802-krakow')
    expect(placePath('en', '@50.06,19.94')).toBe('/en/place/@50.06,19.94')
  })

  it('puts the climate page and the planner under the place', () => {
    expect(climatePath(placePath('pl', '3094802-krakow'))).toBe('/pl/place/3094802-krakow/climate')
    expect(plannerPath(placePath('en', '@50.06,19.94'))).toBe('/en/place/@50.06,19.94/planner')
  })
})
