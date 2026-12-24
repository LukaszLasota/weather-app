import { defineVitestConfig } from '@nuxt/test-utils/config'

export default defineVitestConfig({
  test: {
    environment: 'nuxt',
    environmentOptions: {
      nuxt: { overrides: { runtimeConfig: { public: { accounts: true } } } }
    },
    setupFiles: ['./test/setup.ts'],
    // Mounting the whole layout and running axe takes seconds under coverage.
    testTimeout: 15_000,
    // Starting the Nuxt environment for a file (beforeAll) took over the
    // default 10 s on a busy CI runner with coverage.
    hookTimeout: 30_000,
    // Not UTC: times of a place must not depend on the browser's time zone.
    env: { TZ: 'America/New_York' },
    coverage: {
      include: ['app/**'],
      thresholds: {
        'app/utils/**': { lines: 80 },
        'app/composables/**': { lines: 80 },
        'app/stores/**': { lines: 80 }
      }
    }
  }
})
