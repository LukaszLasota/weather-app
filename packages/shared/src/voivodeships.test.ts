import { describe, expect, it } from 'vitest'
import { voivodeshipByName, voivodeshipOf } from './voivodeships.js'

describe('voivodeships', () => {
  it('come from a county code or a Polish name', () => {
    expect(voivodeshipOf('1811')).toBe('18')
    expect(voivodeshipOf('9911')).toBeNull()
    expect(voivodeshipByName(' Świętokrzyskie ')).toBe('26')
    expect(voivodeshipByName('ŁÓDZKIE')).toBe('10')
    expect(voivodeshipByName('-')).toBeNull()
  })
})
