import { describe, expect, it } from 'vitest'
import {
  accountFailureText,
  emailInToken,
  emailProblem,
  initials,
  newPasswordProblem
} from './account'
import { ApiFailure } from './api'

describe('initials', () => {
  it.each([
    ['Jan Kowalski', 'JK'],
    ['  anna maria nowak ', 'AN'],
    ['jank', 'J'],
    ['Łucja Żak', 'ŁŻ'],
    ['😀 Emoji', '😀E'],
    ['', 'E'],
    ['   ', 'E']
  ])('%j: %s', (name, expected) => {
    expect(initials({ name, email: 'ewa@example.com' })).toBe(expected)
  })
})

describe('accountFailureText', () => {
  const t = (key: string, named?: Record<string, unknown>) =>
    named ? `${key} ${JSON.stringify(named)}` : key

  it.each([
    [new ApiFailure('unavailable'), 'account.failure.unavailable'],
    [new ApiFailure('network'), 'place.error.network'],
    [new ApiFailure('blocked'), 'account.failure.blocked'],
    [new ApiFailure('unknown'), 'place.error.failed'],
    [new ApiFailure('rate_limited'), 'place.error.rateLimitedSoon'],
    [
      new ApiFailure('rate_limited', 30),
      'place.error.rateLimited {"wait":"wait.seconds {\\"n\\":30}"}'
    ]
  ])('%s', (failure, expected) => {
    expect(accountFailureText(failure, t)).toBe(expected)
  })

  it.each([
    ['unknown', 'wrong_credentials', null, 'account.failure.wrongPassword'],
    ['invalid', 'invalid_token', null, 'account.failure.link'],
    ['invalid', 'weak_password', null, 'account.failure.weakPassword'],
    ['invalid', 'leaked_password', null, 'account.failure.leakedPassword'],
    ['unavailable', 'mail_limited', 3600, 'account.failure.mailLimited'],
    ['rate_limited', 'too_many_attempts', null, 'account.failure.attemptsSoon'],
    [
      'rate_limited',
      'too_many_attempts',
      30,
      'account.failure.attempts {"wait":"wait.seconds {\\"n\\":30}"}'
    ]
  ] as const)('%s %s (%s)', (kind, code, seconds, expected) => {
    expect(accountFailureText(new ApiFailure(kind, seconds, { code }), t)).toBe(expected)
  })
})

describe('what is wrong with a field', () => {
  const t = (key: string) => key

  it('takes any address that could be one', () => {
    for (const good of ['jan@example.com', 'jan+a.b@sub.example.co', "o'neil@example.com"])
      expect(emailProblem(good, t), good).toBe('')
    const wrong = ['', 'jan', '-jan@example.com', 'jan@example', 'jan@example.', 'a b@example.com']
    // These look right at first, but the API refuses them, so the field has to say it.
    const refused = [
      'a@b@c.pl',
      'jan@gmail.c',
      'jan..k@wp.pl',
      'jan.@wp.pl',
      'jan@wp.pl,',
      'józef@wp.pl'
    ]
    for (const bad of [...wrong, ...refused, `${'a'.repeat(250)}@wp.pl`])
      expect(emailProblem(bad, t), bad).toBe('account.field.emailWrong')
  })

  it('measures a new password as the API does', () => {
    expect(newPasswordProblem('x'.repeat(9), t)).toBe('account.field.passwordShort')
    expect(newPasswordProblem('x'.repeat(10), t)).toBe('')
    expect(newPasswordProblem('x'.repeat(128), t)).toBe('')
    expect(newPasswordProblem('x'.repeat(129), t)).toBe('account.field.passwordLong')
  })
})

describe('emailInToken', () => {
  const tokenWith = (payload: string) => `x.${Buffer.from(payload).toString('base64url')}.signature`

  it('reads the address a link is for', () => {
    expect(emailInToken(tokenWith('{"email":"żółć~?@example.com"}'))).toBe('żółć~?@example.com')
  })

  it.each([['x'], ['x.y.z'], [tokenWith('{"email":1}')], [tokenWith('null')]])(
    'finds none in %s',
    (token) => expect(emailInToken(token)).toBeNull()
  )
})
