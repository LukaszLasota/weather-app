import { Logger } from '@nestjs/common'
import { errorCode } from '../db/error-code.js'

const logger = new Logger('Auth')

/**
 * Better Auth's messages can quote an address, a token or a failed query with
 * its parameters. The log gets the first line without such parts, and of an
 * error only its code.
 */
export function logAuth(level: string, message: unknown, ...details: unknown[]): void {
  // Some of its calls pass the error in place of the message.
  const text = typeof message === 'string' ? redact(message) : 'Error'
  const code = [message, ...details].map(errorCode).find((found) => found !== undefined)
  const line = `${text}${code ? ` (${code})` : ''}`
  if (level === 'error') logger.error(line)
  else logger.warn(line)
}

function redact(message: string): string {
  return (message.split('\n')[0] ?? '')
    .slice(0, 1000)
    .replace(/\S+(@|%40)\S+/gi, '<address>')
    .replace(/[\w.~+/=%-]{24,}/g, '<value>')
    .slice(0, 200)
}
