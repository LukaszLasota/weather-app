import { type SendMailOptions, createTransport } from 'nodemailer'
import { spawn } from 'node:child_process'
import { errorCode } from '../db/error-code.js'
import { LOCAL_HOSTS, type MailConfig } from './auth-config.js'

export interface Mail {
  to: string
  subject: string
  text: string
  html: string
}

/** Hands a mail over to be delivered; rejects when it was not taken. */
export type MailSender = (mail: Mail) => Promise<void>

const SERVER_MS = 10_000
const PROGRAM_MS = 30_000

export function createMailSender({ route, from }: MailConfig, programMs = PROGRAM_MS): MailSender {
  const send = 'smtpUrl' in route ? bySmtp(route.smtpUrl) : byProgram(route.sendmailPath, programMs)
  return (mail) =>
    send({
      ...mail,
      from: { name: 'WeatherHub', address: from },
      // Nobody's out-of-office reply should come back.
      headers: { 'Auto-Submitted': 'auto-generated' },
      disableFileAccess: true,
      disableUrlAccess: true
    })
}

function bySmtp(smtpUrl: string) {
  const transport = createTransport({
    url: smtpUrl,
    // A link for a new password must not cross the network in the open.
    requireTLS: !LOCAL_HOSTS.has(new URL(smtpUrl).hostname),
    connectionTimeout: SERVER_MS,
    greetingTimeout: SERVER_MS,
    socketTimeout: SERVER_MS
  })
  return async (message: SendMailOptions) => {
    await transport.sendMail(message)
  }
}

/**
 * Nodemailer only writes the message here. It could start the program too, but
 * not end one that hangs, and the host allows only so many processes.
 */
function byProgram(sendmailPath: string, waitMs: number) {
  const composer = createTransport({ streamTransport: true, buffer: true, newline: 'unix' })
  return async (message: SendMailOptions) => {
    const { envelope, message: text } = await composer.sendMail(message)
    // The program would take such an address for an option.
    if (envelope.to.some((address) => address.startsWith('-'))) throw problem('EENVELOPE')
    const args = ['-i', '-f', envelope.from || '', ...envelope.to]
    await new Promise<void>((resolve, reject) => {
      const program = spawn(sendmailPath, args, {
        // It may leave a process behind that delivers; its output must not be waited for.
        stdio: ['pipe', 'ignore', 'ignore'],
        timeout: waitMs,
        killSignal: 'SIGKILL'
      })
      let unread = false
      program.on('error', (error) => reject(problem(errorCode(error) ?? 'unknown')))
      program.on('exit', (code, signal) => {
        if (signal) reject(problem(signal === 'SIGKILL' ? 'timeout' : signal))
        else if (code !== 0) reject(problem(`exit_${code}`))
        else if (unread) reject(problem('EPIPE'))
        else resolve()
      })
      program.stdin.on('error', () => (unread = true))
      program.stdin.end(text)
    })
  }
}

/** Without the message of the original: that one quotes the address. */
const problem = (code: string) =>
  Object.assign(new Error(`The mail program did not take the mail (${code})`), { code })
