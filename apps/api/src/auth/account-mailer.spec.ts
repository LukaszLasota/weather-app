import { Logger } from '@nestjs/common'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AccountMailer } from './account-mailer.js'
import type { AccountMail } from './account-mail.js'
import { MailLimitedError } from './auth-errors.js'
import type { MailLimits } from './mail-limits.js'
import type { MailSender } from './mail-sender.js'

const MINUTE = 60_000
const mail: AccountMail = { kind: 'exists', to: 'jan@example.com', lang: 'pl' }
const settle = () => new Promise((resolve) => setImmediate(resolve))

function start(send: MailSender = () => Promise.resolve()) {
  let now = Date.parse('2026-12-24T12:00:00Z')
  const fullUntil = vi.fn<MailLimits['fullUntil']>(() => Promise.resolve(null))
  const limits = { fullUntil } as unknown as MailLimits
  const mailer = new AccountMailer(send, limits, 'https://weather.example', () => now)
  return { mailer, fullUntil, later: (ms: number) => new Date((now += ms)) }
}

describe('AccountMailer', () => {
  afterEach(() => vi.restoreAllMocks())

  it('knows for an hour that mail fails, and logs why without the address', async () => {
    const error = vi.spyOn(Logger.prototype, 'error').mockImplementation(() => {})
    const lost = Object.assign(new Error(`No route to ${mail.to}`), { code: 'ECONNREFUSED' })
    const { mailer, later } = start(() => Promise.reject(lost))
    const line = (kind: string) => [`A mail was not sent (${kind}) (ECONNREFUSED)`]
    // Only the log hears of a mail that not everyone would get.
    mailer.post({ ...mail, kind: 'reset', token: 'x' })
    mailer.post({ ...mail, kind: 'changed' })
    await settle()
    expect(mailer.state).toBe('ok')
    expect(error.mock.calls).toEqual([line('reset'), line('changed')])
    mailer.post(mail)
    await settle()
    expect(mailer.state).toBe('failing')
    expect(error.mock.calls).toEqual([line('reset'), line('changed'), line('exists')])
    later(59 * MINUTE)
    expect(mailer.state).toBe('failing')
    later(2 * MINUTE)
    expect(mailer.state).toBe('ok')
  })

  it('refuses while the mail of everyone is used up, and says so until then', async () => {
    const { mailer, fullUntil, later } = start()
    await mailer.assertOpen('account')
    expect(mailer.state).toBe('ok')
    const until = new Date(later(0).getTime() + 5 * MINUTE)
    fullUntil.mockResolvedValue(until)
    const refused = mailer.assertOpen('account')
    await expect(refused).rejects.toThrow(MailLimitedError)
    await expect(refused).rejects.toMatchObject({ retryAt: until })
    expect(mailer.state).toBe('limited')
    // The other kind has room sooner; that says nothing about this one.
    fullUntil.mockResolvedValue(new Date(until.getTime() - 2 * MINUTE))
    await expect(mailer.assertOpen('reset')).rejects.toThrow(MailLimitedError)
    later(4 * MINUTE)
    expect(mailer.state).toBe('limited')
    later(MINUTE)
    expect(mailer.state).toBe('ok')
  })
})
