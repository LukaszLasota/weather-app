import { createTransport } from 'nodemailer'
import { within } from '../db/within.js'
import type { MailConfig } from './auth-config.js'

export interface Mail {
  to: string
  subject: string
  text: string
  html: string
}

/** Hands a mail over to be delivered; rejects when it was not taken. */
export type MailSender = (mail: Mail) => Promise<void>

const WAIT_MS = 10_000
/** For the whole of it, because the program of the machine has no limit of its own. */
const ALL_MS = 30_000

export function createMailSender({ route, from }: MailConfig, allMs = ALL_MS): MailSender {
  const transport =
    'smtpUrl' in route
      ? createTransport({
          url: route.smtpUrl,
          connectionTimeout: WAIT_MS,
          greetingTimeout: WAIT_MS,
          socketTimeout: WAIT_MS
        })
      : createTransport({ sendmail: true, path: route.sendmailPath, newline: 'unix' })
  return async (mail) => {
    const sent = transport.sendMail({
      ...mail,
      from: { name: 'WeatherHub', address: from },
      // Nobody's out-of-office reply should come back.
      headers: { 'Auto-Submitted': 'auto-generated' },
      disableFileAccess: true,
      disableUrlAccess: true
    })
    await within(allMs, sent)
  }
}
