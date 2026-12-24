// The mail server of the end-to-end tests: keeps every mail the API sends and
// delivers none. GET http://127.0.0.1:MAIL_HTTP_PORT/?to=<address> answers
// with the mails to that address, oldest first, each with the link in it.
import { createServer as createHttpServer } from 'node:http'
import { createServer } from 'node:net'

const mails = []

/** Undoes SMTP's doubled dots and quoted-printable; enough for the links, which are plain ASCII. */
const decoded = (message) =>
  message
    .replaceAll('\r\n..', '\r\n.')
    .replaceAll('=\r\n', '')
    .replace(/=([0-9A-F]{2})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))

function keep(recipients, message) {
  const [, link] = /<a href="([^"]+\/account\/[^"]*)">/.exec(decoded(message)) ?? []
  mails.push({ recipients, link })
}

createServer((socket) => {
  let buffer = ''
  let inMessage = false
  let recipients = []
  const say = (line) => socket.write(`${line}\r\n`)
  say('220 sink')
  socket.on('error', () => {})
  socket.on('data', (chunk) => {
    buffer += chunk
    for (;;) {
      const end = inMessage ? '\r\n.\r\n' : '\r\n'
      const at = buffer.indexOf(end)
      if (at < 0) return
      const line = buffer.slice(0, at)
      buffer = buffer.slice(at + end.length)
      if (inMessage) {
        keep(recipients, line)
        recipients = []
        inMessage = false
        say('250 kept')
      } else if (/^DATA/i.test(line)) {
        inMessage = true
        say('354 go on')
      } else if (/^QUIT/i.test(line)) {
        say('221 bye')
        socket.end()
      } else {
        const recipient = /^RCPT TO:<(.*?)>/i.exec(line)?.[1]
        if (recipient) recipients.push(recipient)
        say('250 fine')
      }
    }
  })
}).listen(Number(process.env.MAIL_PORT), '127.0.0.1')

createHttpServer((req, res) => {
  const to = new URL(req.url ?? '/', 'http://localhost').searchParams.get('to')
  res.setHeader('content-type', 'application/json')
  res.end(JSON.stringify(mails.filter(({ recipients }) => recipients.includes(to))))
}).listen(Number(process.env.MAIL_HTTP_PORT), '127.0.0.1')
