import { describe, expect, it } from 'vitest'
import { ownCookies } from './own-cookies.js'

const SESSION = '__Host-weatherhub.session_token=abc.def%3D'
const STATE = '__Host-weatherhub.oauth_state=xyz'

describe('ownCookies', () => {
  it('keeps ours and drops the rest', () => {
    expect(ownCookies(SESSION)).toBe(SESSION)
    expect(ownCookies(`i18n_redirected=pl; ${SESSION};${STATE}; a=1`)).toBe(` ${SESSION};${STATE}`)
    expect(ownCookies(`a=${SESSION}; __Host-weatherhub.=x; __Host-weatherhub.session_token`)).toBe(
      undefined
    )
    expect(ownCookies('')).toBeUndefined()
    expect(
      ownCookies(`x${SESSION}; X${STATE}; ${STATE.toLowerCase().replace('__host', '__HOST')}`)
    ).toBe(undefined)
  })

  // Everything that trim() removes, but a space and a tab, and what looks like it.
  it.each(
    [
      ...'\u000a\u000b\u000c\u000d\u00a0\u0085\u1680\u2000\u2007\u2028\u2029\u202f\u205f\u3000\ufeff',
      '"',
      ' \u00a0'
    ].map((before) => [JSON.stringify(before), before] as const)
  )('drops one with %s before its name, and one after its name', (_name, before) => {
    expect(ownCookies(`${before}${SESSION}; ${STATE}`)).toBe(` ${STATE}`)
    expect(ownCookies(SESSION.replace('=', `${before}=`))).toBeUndefined()
  })
})
