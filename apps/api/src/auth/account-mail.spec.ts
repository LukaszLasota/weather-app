import { describe, expect, it } from 'vitest'
import { type AccountMail, composeMail } from './account-mail.js'

const ORIGIN = 'https://weather.example'
const to = 'jan@example.com'
const token = 'aA0-_.b'

describe('composeMail', () => {
  it.each([
    [{ kind: 'confirm', to, lang: 'pl', token }, '/pl/account/confirm/#token=aA0-_.b'],
    [{ kind: 'reset', to, lang: 'en', token }, '/en/account/new-password/#token=aA0-_.b'],
    [{ kind: 'exists', to, lang: 'en' }, '/en/account/sign-in/'],
    [{ kind: 'changed', to, lang: 'pl' }, '/pl/account/forgot/']
  ] satisfies [AccountMail, string][])('gives $kind a link to our page', (mail, path) => {
    const { to: recipient, subject, text, html } = composeMail(mail, ORIGIN)
    expect(recipient).toBe(to)
    expect(subject).not.toBe('')
    expect(text).toContain(`: ${ORIGIN}${path}\n`)
    expect(html).toContain(`<a href="${ORIGIN}${path}">`)
    expect(html).toContain(`<html lang="${mail.lang}">`)
  })

  it('keeps a token from ending the link', () => {
    const { html } = composeMail({ kind: 'reset', to, lang: 'pl', token: '"><b>' }, ORIGIN)
    expect(html).not.toContain('<b>')
  })
})
