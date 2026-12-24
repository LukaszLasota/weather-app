import { expect, it } from 'vitest'
import { returnAddress } from './sign-in-pages.js'

const ORIGIN = 'https://weather.example'
const FAILED = `${ORIGIN}/en/account/sign-in/?error=failed`

it.each([null, '', '/pl/account/', 'https://evil.example/', 'https://evil.example/?error=x'])(
  'never sends anyone to an address that is not ours: %j',
  (redirect) => {
    expect(returnAddress(ORIGIN, redirect, {})).toBe(FAILED)
  }
)
