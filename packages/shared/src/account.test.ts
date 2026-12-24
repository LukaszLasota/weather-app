import { describe, expect, it } from 'vitest'
import { accountOptionsSchema, accountSchema } from './account.js'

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
    const options = { password: false, google: false, github: true }
    expect(accountOptionsSchema.parse(options)).toEqual(options)
    expect(accountOptionsSchema.safeParse({ password: true }).success).toBe(false)
  })
})
