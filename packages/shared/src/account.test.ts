import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import {
  accountOptionsSchema,
  accountSchema,
  emailConfirmationSchema,
  passwordForgottenSchema,
  passwordResetSchema,
  passwordSignInSchema,
  signUpSchema
} from './account.js'
import { EMAIL_PATTERN } from './limits.js'

const account = {
  id: 'abc',
  name: 'Jan',
  email: 'jan@example.com',
  image: null,
  createdAt: '2026-12-24T12:00:00.000Z'
}

describe('accountSchema', () => {
  it('accepts an account, with or without a photo', () => {
    expect(accountSchema.parse(account)).toEqual(account)
    expect(accountSchema.parse({ ...account, image: '/api/account/avatar' }).image).toBeTruthy()
  })

  it('refuses an account without an id, which the front end tells people apart by', () => {
    expect(accountSchema.safeParse({ ...account, id: '' }).success).toBe(false)
  })
})

describe('accountOptionsSchema', () => {
  it('needs an answer for every way to sign in', () => {
    const options = { password: false, google: false, github: true, mail: 'ok' as const }
    expect(accountOptionsSchema.parse(options)).toEqual(options)
    expect(accountOptionsSchema.safeParse({ password: true }).success).toBe(false)
  })
})

describe('the forms about a password', () => {
  const form = { lang: 'pl', name: ' Jan ', email: 'Jan@Example.com', password: 'x'.repeat(10) }

  it('take an address in lower case and a name without the spaces around it', () => {
    expect(signUpSchema.parse(form)).toEqual({ ...form, name: 'Jan', email: 'jan@example.com' })
    expect(signUpSchema.safeParse({ ...form, email: '-jan@example.com' }).success).toBe(false)
    // The rest is Zod's own pattern: a new version of it may bring a better one.
    const same = (pattern: RegExp) => pattern.source.replaceAll('\\-', '-')
    expect(same(EMAIL_PATTERN)).toBe(same(z.regexes.email).replace('^', '^(?!-)'))
    expect(passwordForgottenSchema.parse({ lang: 'en', email: 'A@B.example' }).email).toBe(
      'a@b.example'
    )
  })

  it('measure a new password, and take any for signing in', () => {
    const accepts = (password: string) => [
      signUpSchema.safeParse({ ...form, password }).success,
      passwordResetSchema.safeParse({ lang: 'pl', token: 'x', password }).success,
      passwordSignInSchema.safeParse({ ...form, password }).success,
      emailConfirmationSchema.safeParse({ token: 'x', password }).success
    ]
    expect(accepts('x'.repeat(9))).toEqual([false, false, true, true])
    expect(accepts('x'.repeat(128))).toEqual([true, true, true, true])
    expect(accepts('x'.repeat(129))).toEqual([false, false, false, false])
    expect(accepts('')).toEqual([false, false, false, false])
  })

  it('of a page from before the language was asked for still sets a password', () => {
    const { lang } = passwordResetSchema.parse({ token: 'x', password: 'kawa z mlekiem' })
    expect(lang).toBe('pl')
    expect(
      passwordResetSchema.safeParse({ lang: 'de', token: 'x', password: 'kawa z mlekiem' }).success
    ).toBe(false)
  })

  it('refuse half a character in a name', () => {
    expect(signUpSchema.safeParse({ ...form, name: 'Jan\ud83d' }).success).toBe(false)
    expect(signUpSchema.safeParse({ ...form, name: 'Jan 😀' }).success).toBe(true)
  })
})
