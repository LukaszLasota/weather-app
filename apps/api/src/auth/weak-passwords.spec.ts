import { PASSWORD_LENGTH } from '@weatherhub/shared'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { isWeakPassword } from './weak-passwords.js'

const about = ['Łucja Kowalska-Nowak', 'lucja.kowalska89@poczta.example']

describe('isWeakPassword', () => {
  it.each(['1234567890', 'qwertyuiop', 'password123', 'PassWord123', '1q2w3e4r5t', 'basketball'])(
    'refuses %s, one of the most common',
    (password) => expect(isWeakPassword(password)).toBe(true)
  )

  it.each(['aaaaaaaaaaaa', 'abcabcabcabc', '          '])(
    'refuses "%s", a few characters over and over',
    (password) => expect(isWeakPassword(password)).toBe(true)
  )

  it.each(['WeatherHub2026', 'pogodapogoda', 'moja pogoda!'])(
    'refuses %s, little more than the name of the site',
    (password) => expect(isWeakPassword(password)).toBe(true)
  )

  it.each(['kowalska1989', 'ŁucjaKowalska', 'nowak-nowak-1', 'poczta12345'])(
    'refuses %s for someone it is about, and no one else',
    (password) => {
      expect(isWeakPassword(password, about)).toBe(true)
      expect(isWeakPassword(password)).toBe(false)
    }
  )

  it.each([
    'jan.kowal@poczta.example',
    'jan.kowal@poczta.example1',
    'Jan.Kowal@Poczta.example',
    'jan.kowal2',
    'ola_77_x@a.example',
    'ola_77_x99'
  ])('refuses %s, little more than an address', (password) => {
    const addresses = ['Jan', 'jan.kowal@poczta.example', 'ola_77_x@a.example']
    expect(isWeakPassword(password, addresses)).toBe(true)
  })

  it.each(['kawa z mlekiem', 'pogoda na jutro rano', 'kowalska lubi czarną kawę', 'k7#Qz!m2Wx'])(
    'takes %s',
    (password) => expect(isWeakPassword(password, about)).toBe(false)
  )

  it('does not mind a person without a word of their own', () => {
    expect(isWeakPassword('kawa z mlekiem', ['', '李', '@'])).toBe(false)
  })

  it('knows the ten thousand most common ones of a length we take', () => {
    // Longer or shorter passwords than today's need the list made anew.
    expect(PASSWORD_LENGTH).toEqual({ min: 10, max: 128 })
    const list = readFileSync(new URL('../../data/common-passwords.txt', import.meta.url), 'utf8')
    expect(new Set(list.match(/^[\w-]{8}$/gm)).size).toBe(10_000)
  })
})
