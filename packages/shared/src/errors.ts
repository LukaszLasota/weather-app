import { z } from 'zod'

/** Error codes the API puts in the `error` field (other errors carry the HTTP status name). */
export const apiErrorCodeSchema = z.enum([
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
export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>

/** The body of every error response. */
export const apiErrorSchema = z.object({
  statusCode: z.number().int().min(400).max(599),
  error: z.string(),
  message: z.union([z.string(), z.array(z.string())])
})
export type ApiError = z.infer<typeof apiErrorSchema>
