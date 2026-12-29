// The package has no types of its own; this is the part we use.
declare module 'web-push' {
  import type { PushTarget } from '@weatherhub/shared'

  export function generateRequestDetails(
    target: PushTarget,
    payload: string,
    options: {
      vapidDetails: { subject: string; publicKey: string; privateKey: string }
      TTL: number
      urgency: 'very-low' | 'low' | 'normal' | 'high'
    }
  ): { headers: Record<string, string | number>; body: Buffer }
}
