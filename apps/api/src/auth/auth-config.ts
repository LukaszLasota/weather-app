export interface ProviderCredentials {
  clientId: string
  clientSecret: string
}

export interface MailConfig {
  smtpUrl: string
  from: string
}

export interface AuthConfig {
  /** The address people open the site at, without a path: cookies and OAuth belong to it. */
  origin: string
  /** Signs the session cookie. */
  secret: string
  google: ProviderCredentials | null
  github: ProviderCredentials | null
  mail: MailConfig | null
}

/**
 * Accounts are an extra: without their settings, or with wrong ones, the API
 * serves the weather as before and only the account routes answer 503.
 */
export type AuthSetup =
  | { state: 'off' }
  | { state: 'misconfigured'; problems: string[] }
  | { state: 'on'; config: AuthConfig }

const NAMES = [
  'APP_ORIGIN',
  'AUTH_SECRET',
  'GOOGLE_CLIENT_ID',
  'GOOGLE_CLIENT_SECRET',
  'GITHUB_CLIENT_ID',
  'GITHUB_CLIENT_SECRET',
  'SMTP_URL',
  'MAIL_FROM'
] as const
type Name = (typeof NAMES)[number]

const MIN_SECRET_LENGTH = 32
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1'])

/**
 * Reads the account settings. Never throws, and `problems` name the variables
 * but never quote a value: they go to the log, and most values are secrets.
 */
export function loadAuthSetup(env: Record<string, string | undefined>): AuthSetup {
  const value = (name: Name) => env[name]?.trim() ?? ''
  if (NAMES.every((name) => value(name) === '')) return { state: 'off' }

  const problems: string[] = []
  const pair = (first: Name, second: Name): [string, string] | null => {
    if (value(first) !== '' && value(second) !== '') return [value(first), value(second)]
    if (value(first) !== '') problems.push(`${first} is set without ${second}`)
    if (value(second) !== '') problems.push(`${second} is set without ${first}`)
    return null
  }
  const provider = (id: Name, secret: Name): ProviderCredentials | null => {
    const found = pair(id, secret)
    return found && { clientId: found[0], clientSecret: found[1] }
  }

  const origin = value('APP_ORIGIN')
  if (origin === '') problems.push('APP_ORIGIN is not set')
  else if (!isOrigin(origin))
    problems.push('APP_ORIGIN must be an https address without a path, like https://example.com')

  const secret = value('AUTH_SECRET')
  if (secret === '') problems.push('AUTH_SECRET is not set')
  else if (secret.length < MIN_SECRET_LENGTH)
    problems.push(`AUTH_SECRET must have at least ${MIN_SECRET_LENGTH} characters`)

  const google = provider('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET')
  const github = provider('GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET')
  const mail = pair('SMTP_URL', 'MAIL_FROM')
  if (mail && !isSmtpUrl(mail[0])) problems.push('SMTP_URL must be smtp://host:port or smtps://…')
  if (mail && !/^[^\s@<>]+@[^\s@<>]+$/.test(mail[1]))
    problems.push('MAIL_FROM must be a plain e-mail address')

  if (problems.length > 0) return { state: 'misconfigured', problems }
  return {
    state: 'on',
    config: { origin, secret, google, github, mail: mail && { smtpUrl: mail[0], from: mail[1] } }
  }
}

/** An exact origin: https, or http on this computer (the end-to-end tests). */
function isOrigin(value: string): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  const secure =
    url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname))
  return secure && url.origin === value
}

function isSmtpUrl(value: string): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  return (url.protocol === 'smtp:' || url.protocol === 'smtps:') && url.hostname !== ''
}
