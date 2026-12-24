import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { startSmtpSink } from '../../test/smtp-sink.js'
import { createMailSender } from './mail-sender.js'

const from = 'noreply@weather.example'
const mail = { to: 'jan@example.com', subject: 'Zażółć', text: 'Gęślą\n', html: '<p>jaźń</p>' }

describe('createMailSender', () => {
  let folder: string
  beforeAll(async () => {
    folder = await mkdtemp(join(tmpdir(), 'weatherhub-mail-'))
  })
  afterAll(() => rm(folder, { recursive: true }))

  /** A stand-in for the `sendmail` of the server, ending with `code`. */
  async function program(name: string, code: number) {
    const path = join(folder, name)
    const script = `#!/bin/sh\necho "$@" > "$0.args"\ncat > "$0.mail"\nexit ${code}\n`
    await writeFile(path, script, { mode: 0o700 })
    return path
  }

  it('hands mail to the program of the machine', async () => {
    const path = await program('sendmail', 0)
    await createMailSender({ route: { sendmailPath: path }, from })(mail)
    expect(await readFile(`${path}.args`, 'utf8')).toBe(`-i -f ${from} ${mail.to}\n`)
    const message = await readFile(`${path}.mail`, 'utf8')
    expect(message).toContain(`From: WeatherHub <${from}>\n`)
    expect(message).toContain('Auto-Submitted: auto-generated\n')
    expect(message).toMatch(/^Content-Type: text\/plain/m)
    expect(message).toMatch(/^Content-Type: text\/html/m)
    expect(message).not.toContain('\r')
  })

  it('fails when the program does, or is not there', async () => {
    const broken = createMailSender({ route: { sendmailPath: await program('broken', 75) }, from })
    await expect(broken(mail)).rejects.toThrow('75')
    const missing = createMailSender({ route: { sendmailPath: join(folder, 'none') }, from })
    await expect(missing(mail)).rejects.toMatchObject({ code: 'ENOENT' })
  })

  it('gives up on a program that hangs', async () => {
    const path = join(folder, 'slow')
    await writeFile(path, '#!/bin/sh\nexec sleep 2\n', { mode: 0o700 })
    const send = createMailSender({ route: { sendmailPath: path }, from }, 100)
    await expect(send(mail)).rejects.toMatchObject({ code: 'timeout' })
  })

  it('never lets an address become an option of the program', async () => {
    const path = await program('careful', 0)
    const send = createMailSender({ route: { sendmailPath: path }, from })
    await expect(send({ ...mail, to: '-bs@example.com' })).rejects.toThrow('Invalid envelope')
    await expect(readFile(`${path}.args`)).rejects.toThrow()
  })

  it('sends through a mail server too', async () => {
    const sink = await startSmtpSink()
    await createMailSender({ route: { smtpUrl: sink.url }, from })(mail)
    await sink.close()
    expect(sink.received).toHaveLength(1)
    expect(sink.received[0]?.recipients).toEqual([mail.to])
    expect(sink.received[0]?.message).toContain(`From: WeatherHub <${from}>`)
  })
})
