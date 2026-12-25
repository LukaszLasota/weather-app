export interface ProviderCredentials {
  clientId: string
  clientSecret: string
}

/** Where mail goes out: an SMTP server, or the machine's own `sendmail`. */
export type MailRoute = { smtpUrl: string } | { sendmailPath: string }

export interface MailConfig {
  route: MailRoute
  from: string
}

export interface AuthConfig {
  /** The address people open the site at, without a path: cookies and OAuth belong to it. */
  origin: string
  /** Signs the session cookie. */
  secret: string
  google: ProviderCredentials | null
  github: ProviderCredentials | null
  /** Without it there is no signing in with a password: addresses could not be confirmed. */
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
  'MAIL_URL',
  'MAIL_FROM'
] as const
type Name = (typeof NAMES)[number]

const MIN_SECRET_LENGTH = 32
/** Fewer different characters than any random value of that length has. */
const MIN_SECRET_VARIETY = 8
/** The secrets of DDEV and of the end-to-end tests are in the public repo. */
const PUBLIC_SECRET = /^(?:local-development|end-to-end-tests)-only/
export const LOCAL_HOSTS: ReadonlySet<string> = new Set(['localhost', '127.0.0.1'])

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
  else if (
    new Set(secret).size < MIN_SECRET_VARIETY ||
    (PUBLIC_SECRET.test(secret) && !isLocal(origin))
  )
    problems.push('AUTH_SECRET must be random, like the output of `openssl rand -base64 32`')

  const google = provider('GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET')
  const github = provider('GITHUB_CLIENT_ID', 'GITHUB_CLIENT_SECRET')
  const mail = mailConfig(pair('MAIL_URL', 'MAIL_FROM'), problems)

  if (problems.length > 0) return { state: 'misconfigured', problems }
  return { state: 'on', config: { origin, secret, google, github, mail } }
}

/** This computer: DDEV, `nuxt dev` or the end-to-end tests. */
const isLocal = (origin: string): boolean => {
  const host = URL.parse(origin)?.hostname ?? ''
  return LOCAL_HOSTS.has(host) || host.endsWith('.ddev.site')
}

/** An exact origin: https, or http on this computer (the end-to-end tests). */
function isOrigin(value: string): boolean {
  if (!URL.canParse(value)) return false
  const url = new URL(value)
  const secure =
    url.protocol === 'https:' || (url.protocol === 'http:' && LOCAL_HOSTS.has(url.hostname))
  return secure && url.origin === value
}

function mailConfig(pair: [string, string] | null, problems: string[]): MailConfig | null {
  if (!pair) return null
  const [url, from] = pair
  const route = mailRoute(url)
  if (!route) problems.push('MAIL_URL must be smtp://host:port, smtps://… or sendmail:/path')
  const plain = /^[^\s@<>]+@[^\s@<>]+$/.test(from)
  if (!plain) problems.push('MAIL_FROM must be a plain e-mail address')
  return route && plain ? { route, from } : null
}

function mailRoute(value: string): MailRoute | null {
  const url = URL.parse(value)
  if (url?.protocol === 'sendmail:' && /^\/[^/]/.test(url.pathname) && url.host === '')
    return { sendmailPath: url.pathname }
  const smtp = url?.protocol === 'smtp:' || url?.protocol === 'smtps:'
  return smtp && url.hostname !== '' ? { smtpUrl: value } : null
}
