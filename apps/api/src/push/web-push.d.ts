// The package has no types of its own; this is the part we use.
declare module 'web-push' {
  import type { PushTarget } from '@weatherhub/shared'

  export function generateRequestDetails(
    target: PushTarget,
    payload: string,
    options: {
      headers: Record<string, string>
      TTL: number
      urgency: 'very-low' | 'low' | 'normal' | 'high'
    }
  ): { headers: Record<string, string | number>; body: Buffer }

  export function getVapidHeaders(
    audience: string,
    subject: string,
    publicKey: string,
    privateKey: string,
    contentEncoding: 'aes128gcm'
  ): { Authorization: string }
}
