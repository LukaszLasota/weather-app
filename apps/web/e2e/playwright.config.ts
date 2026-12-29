import { defineConfig, devices } from '@playwright/test'
import { createECDH } from 'node:crypto'

// The static build (`nuxt generate`) behind a server with the production
// rules, and the API from its build, on its own database, with Open-Meteo and
// NASA POWER answered by e2e/support/fake-sources.mjs. Build first (`pnpm build`
// in the repository root); docs/development.md has the rest.
const DATABASE_URL = process.env.E2E_DATABASE_URL
if (!DATABASE_URL) throw new Error('E2E_DATABASE_URL is not set: see docs/development.md')

const WEB_PORT = 3100
const API_PORT = 3101
const MAIL_PORT = 3102
/** Where the tests read the mails; `linkMailedTo` in e2e/tests/sign-in.ts knows it too. */
const MAIL_HTTP_PORT = 3103
const ORIGIN = `http://127.0.0.1:${WEB_PORT}`

/** The keys for notifications, new for each run: none belong in the repository. */
const vapid = createECDH('prime256v1')
vapid.generateKeys()
// Without the zeros it begins with, one key in 256 is shorter.
const vapidPrivate = Buffer.from(vapid.getPrivateKey('hex').padStart(64, '0'), 'hex')

export default defineConfig({
  testDir: './tests',
  testMatch: '*.e2e.ts',
  outputDir: './test-results',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI
    ? [['list'], ['html', { outputFolder: './report', open: 'never' }]]
    : 'list',
  use: {
    baseURL: ORIGIN,
    locale: 'pl-PL',
    timezoneId: 'Europe/Warsaw',
    trace: 'retain-on-failure',
    // `page.route` does not see what goes through a service worker. Only
    // tests/offline.e2e.ts lets it in.
    serviceWorkers: 'block'
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'] } },
    { name: 'phone', use: { ...devices['Pixel 7'] } }
  ],
  webServer: [
    {
      // From apps/web: the migrations, a clean database, then the API.
      command:
        'node ../api/dist/migrate.js && node e2e/support/prepare-db.mjs && node --import ./e2e/support/fake-sources.mjs ../api/dist/main.js',
      cwd: '..',
      env: {
        DATABASE_URL,
        PORT: String(API_PORT),
        // Accounts, with invented credentials: fake-sources.mjs answers for both.
        APP_ORIGIN: ORIGIN,
        AUTH_SECRET: 'end-to-end-tests-only-0123456789abcdef',
        GOOGLE_CLIENT_ID: 'e2e-google',
        GOOGLE_CLIENT_SECRET: 'e2e',
        GITHUB_CLIENT_ID: 'e2e-github',
        GITHUB_CLIENT_SECRET: 'e2e',
        MAIL_URL: `smtp://127.0.0.1:${MAIL_PORT}`,
        MAIL_FROM: 'noreply@weather.example',
        VAPID_PUBLIC_KEY: vapid.getPublicKey('base64url'),
        VAPID_PRIVATE_KEY: vapidPrivate.toString('base64url')
      },
      // A 503 until the hourly task has collected the stations, 15 s after the
      // start: the tests of the air read them.
      url: `http://127.0.0.1:${API_PORT}/api/air/stations`,
      reuseExistingServer: false,
      stdout: 'ignore',
      stderr: 'pipe'
    },
    {
      command: 'node e2e/support/mail-sink.mjs',
      cwd: '..',
      env: { MAIL_PORT: String(MAIL_PORT), MAIL_HTTP_PORT: String(MAIL_HTTP_PORT) },
      url: `http://127.0.0.1:${MAIL_HTTP_PORT}/`,
      reuseExistingServer: false
    },
    {
      command: 'node e2e/support/static-server.mjs',
      cwd: '..',
      env: { PORT: String(WEB_PORT), API_PORT: String(API_PORT) },
      url: `${ORIGIN}/pl/`,
      reuseExistingServer: false
    }
  ]
})
