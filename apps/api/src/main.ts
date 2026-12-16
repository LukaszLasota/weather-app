import { NestFactory } from '@nestjs/core'
import { AppModule } from './app.module.js'
import { loadConfig } from './config/config.js'

const config = loadConfig(process.env)
const app = await NestFactory.create(AppModule.forRoot(config))
app.setGlobalPrefix('api')
// Closes the database pool on SIGTERM/SIGINT.
app.enableShutdownHooks()
// Loopback only: the web server in front of it proxies /api here.
await app.listen(config.port, '127.0.0.1')
