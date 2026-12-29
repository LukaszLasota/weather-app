import type { PushMessage, PushTarget } from '@weatherhub/shared'
import { generateRequestDetails, getVapidHeaders } from 'web-push'
import { errorCode } from '../db/error-code.js'
import { readBody } from '../http/read-body.js'
import type { PushConfig } from './push-config.js'
import { PushFailedError, PushGoneError } from './push-errors.js'
import { pushServiceOf } from './push-services.js'

export interface PushOptions {
  /** How long the push service keeps the message for a device that is off or offline. */
  ttlSeconds: number
  /** `high` also wakes a phone that is saving its battery. */
  urgency: 'normal' | 'high'
}
/** Gives a message to the push service of one browser. */
export type PushSender = (
  target: PushTarget,
  message: PushMessage,
  options: PushOptions
) => Promise<void>

const TIMEOUT_MS = 10_000
/** Apple asks for one signature to be used for a while, not a new one for each message. */
export const SIGNATURE_USED_MS = 60 * 60_000

export function createPushSender({ subject, publicKey, privateKey }: PushConfig): PushSender {
  const signatures = new Map<string, { Authorization: string; until: number }>()
  /** Says who sends, to one push service; good for 12 hours. */
  function signature(audience: string): { Authorization: string } {
    const known = signatures.get(audience)
    if (known && known.until > Date.now()) return known
    const made = getVapidHeaders(audience, subject, publicKey, privateKey, 'aes128gcm')
    const kept = { ...made, until: Date.now() + SIGNATURE_USED_MS }
    // Apple and Microsoft have many addresses, so they would pile up.
    for (const [one, { until }] of signatures) if (until <= Date.now()) signatures.delete(one)
    signatures.set(audience, kept)
    return kept
  }
  return async (target, message, { ttlSeconds, urgency }) => {
    const service = pushServiceOf(target.endpoint)
    if (!service) throw new PushFailedError('unknown service', 'not sent')
    let response: Response
    try {
      const { Authorization } = signature(new URL(target.endpoint).origin)
      const options = { headers: { Authorization }, TTL: ttlSeconds, urgency }
      const { headers, body } = generateRequestDetails(target, JSON.stringify(message), options)
      response = await fetch(target.endpoint, {
        method: 'POST',
        headers: withoutLength(headers),
        body: new Uint8Array(body),
        redirect: 'manual',
        signal: AbortSignal.timeout(TIMEOUT_MS)
      })
    } catch (error) {
      const name = error instanceof Error ? error.name : 'unknown'
      throw new PushFailedError(service, errorCode(error) ?? name)
    }
    const reason = await reasonOf(response)
    if (response.status === 404 || response.status === 410) throw new PushGoneError()
    if (!response.ok)
      throw new PushFailedError(service, [`HTTP ${response.status}`, reason].join(' ').trim())
  }
}

/** `fetch` adds the length itself, and two of them are an error. */
const withoutLength = (headers: Record<string, string | number>) =>
  Object.entries(headers)
    .filter(([name]) => name !== 'Content-Length')
    .map(([name, value]): [string, string] => [name, String(value)])

/** Apple's one word for what is wrong, like `BadJwtToken`; nothing else is for the log. */
async function reasonOf(response: Response): Promise<string> {
  try {
    const { reason } = JSON.parse(String(await readBody(response, 1000))) as { reason?: unknown }
    return typeof reason === 'string' && /^[A-Za-z]{1,40}$/.test(reason) ? reason : ''
  } catch {
    return ''
  }
}
