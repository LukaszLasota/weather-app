import { Logger } from '@nestjs/common'
import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module.js'
import { loadConfig } from './config/config.js'
import { configureApp } from './configure-app.js'
import { AppLogger } from './observability/app-logger.js'

// On the server stdout and stderr go to a log file. A full disk must not take
// the API down: an unhandled write error would end the process.
for (const stream of [process.stdout, process.stderr]) stream.on('error', () => {})

const config = loadConfig(process.env)
// One JSON object per line. The watchdog's "Listening on" check reads the raw
// line, which still holds that text inside the JSON.
const app = await NestFactory.create(AppModule.forRoot(config), { logger: new AppLogger() })
configureApp(app)
// On SIGTERM/SIGINT Nest closes the server and the database pool, but it waits
// for open requests and queries; a stalled database would keep the process
// alive. Give it 3 s, then exit anyway. Other signals keep their defaults.
const shutdownSignals = ['SIGTERM', 'SIGINT'] as const
for (const signal of shutdownSignals) {
  process.once(signal, () => setTimeout(() => process.exit(1), 3000).unref())
}
app.enableShutdownHooks([...shutdownSignals])
// Never open to the network: a unix socket on the server, where the loopback
// interface is shared with other accounts, and the loopback elsewhere.
if (config.socket) await app.listen(config.socket)
else await app.listen(config.port, '127.0.0.1')
const address = config.socket ?? `127.0.0.1:${config.port}`
// The server's watchdog (scripts/deploy/server/ensure-api.sh) waits for this
// exact line: only the process that holds the address can log it.
new Logger('Bootstrap').log(`Listening on ${address} (pid ${process.pid})`)
