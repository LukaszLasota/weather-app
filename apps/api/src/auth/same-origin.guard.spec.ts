import { describe, expect, it } from 'vitest'
import { isSameOrigin } from './same-origin.guard.js'

const ORIGIN = 'https://weather.example'

describe('isSameOrigin', () => {
  it.each([
    ['our page', { 'sec-fetch-site': 'same-origin', origin: ORIGIN }, true],
    ['our page in an older browser', { origin: ORIGIN }, true],
    ['a neighbour on the shared domain', { 'sec-fetch-site': 'same-site', origin: ORIGIN }, false],
    ['another site', { 'sec-fetch-site': 'cross-site' }, false],
    ['a link typed by hand', { 'sec-fetch-site': 'none' }, false],
    ['another origin', { origin: 'https://weather.example.evil' }, false],
    ['a hidden origin', { origin: 'null' }, false],
    ['neither header', {}, false]
  ])('%s', (_case, headers, expected) => {
    expect(isSameOrigin(headers, ORIGIN)).toBe(expected)
  })
})
