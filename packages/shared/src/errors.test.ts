import { describe, expect, it } from 'vitest'
import { apiErrorCodeSchema, apiErrorSchema } from './errors.js'

describe('apiErrorSchema', () => {
  it('accepts our error codes and plain HTTP errors', () => {
    expect(
      apiErrorSchema.parse({ statusCode: 503, error: 'budget_exhausted', message: 'Try later' })
    ).toMatchObject({ error: 'budget_exhausted' })
    expect(
      apiErrorSchema.parse({ statusCode: 400, error: 'Bad Request', message: ['lat: Invalid'] })
    ).toMatchObject({ statusCode: 400 })
  })

  it('rejects an error without a status code', () => {
    expect(apiErrorSchema.safeParse({ error: 'source_error', message: 'x' }).success).toBe(false)
  })
})

describe('apiErrorCodeSchema', () => {
  it('lists every code the API sends', () => {
    expect(apiErrorCodeSchema.options).toEqual([
      'source_unavailable',
      'budget_exhausted',
      'source_error',
      'too_many_new_places',
      'place_not_found',
      'not_signed_in',
      'cross_site_request',
      'accounts_unavailable',
      'account_mismatch',
      'version_conflict',
      'session_not_fresh',
      'last_sign_in_method',
      'wrong_credentials',
      'weak_password',
      'leaked_password',
      'too_many_attempts',
      'invalid_token',
      'mail_limited',
      'push_unavailable',
      'push_off',
      'push_failed'
    ])
  })
})
