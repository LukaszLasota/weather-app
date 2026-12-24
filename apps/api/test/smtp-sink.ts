import { type AddressInfo, createServer } from 'node:net'

/** A mail server that keeps what it gets, headers and all, and delivers nothing. */
export async function startSmtpSink(host = '127.0.0.1') {
  const received: { recipients: string[]; message: string }[] = []
  const server = createServer((socket) => {
    let buffer = ''
    let inMessage = false
    let recipients: string[] = []
    const say = (line: string) => socket.write(`${line}\r\n`)
    say('220 sink')
    socket.on('error', () => {})
    socket.on('data', (chunk) => {
      buffer += chunk.toString()
      for (;;) {
        const end = inMessage ? '\r\n.\r\n' : '\r\n'
        const at = buffer.indexOf(end)
        if (at < 0) return
        const line = buffer.slice(0, at)
        buffer = buffer.slice(at + end.length)
        if (inMessage) {
          received.push({ recipients, message: line })
          recipients = []
          inMessage = false
          say('250 kept')
        } else if (/^DATA/i.test(line)) {
          inMessage = true
          say('354 go on')
        } else if (/^STARTTLS/i.test(line)) {
          say('502 only in the open')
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
  })
  await new Promise<void>((resolve) => server.listen(0, host, resolve))
  return {
    url: `smtp://${host}:${(server.address() as AddressInfo).port}`,
    received,
    close: () => new Promise((resolve) => server.close(resolve))
  }
}
