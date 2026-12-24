import tailwindcss from '@tailwindcss/vite'
import { NOW_HINT_SCRIPT, THEME_SCRIPT } from './app/utils/theme-script'

// Built as a static site (`nuxt generate`); the API is served under /api on the same host.
export default defineNuxtConfig({
  compatibilityDate: '2026-12-15',
  modules: [
    '@nuxt/eslint',
    '@nuxt/test-utils/module',
    '@nuxtjs/i18n',
    '@pinia/nuxt',
    'reka-ui/nuxt'
  ],
  // Components by file name (AppHeader, UiButton), whatever folder they sit in.
  components: [{ path: '~/components', pathPrefix: false }],
  // Fonts are served from our own host (no third-party requests).
  css: ['~/assets/css/fonts.css', '~/assets/css/main.css'],
  app: {
    head: {
      // The app shell (200.html) before hydration; app.vue sets the page's own language.
      htmlAttrs: { lang: 'en' },
      title: 'WeatherHub',
      // Before the first paint, so a reload never flashes the other theme.
      script: [
        { innerHTML: THEME_SCRIPT, tagPosition: 'head' },
        { innerHTML: NOW_HINT_SCRIPT, tagPosition: 'head' }
      ]
    }
  },
  // Whether the site speaks of accounts (the button in the header, the privacy
  // page): NUXT_PUBLIC_ACCOUNTS=true when it is built. The pages under
  // /account/ are there without it too, to be tried out by their address.
  runtimeConfig: { public: { accounts: false } },
  // Type-check the Storybook config too: preview runs in the app, main in Node;
  // the end-to-end tests run in Node as well.
  typescript: {
    tsConfig: { include: ['../.storybook/preview.ts'] },
    nodeTsConfig: { include: ['../.storybook/main.ts', '../e2e/**/*.ts'] }
  },
  // Every page lives under /pl/ or /en/ with the same path names. The bare root
  // is public/index.html (plus a 302 in .htaccess), since the prefix strategy
  // renders no page there. Messages load per locale as separate chunks.
  i18n: {
    locales: [
      { code: 'pl', language: 'pl-PL', name: 'Polski', file: 'pl.json' },
      { code: 'en', language: 'en-GB', name: 'English', file: 'en.json' }
    ],
    strategy: 'prefix',
    defaultLocale: 'en',
    detectBrowserLanguage: {
      useCookie: true,
      cookieKey: 'i18n_redirected',
      redirectOn: 'root',
      fallbackLocale: 'en'
    }
  },
  hooks: {
    // 268 KB of county borders, for one layer of the map: no visitor should
    // load them ahead (the map page would have a <link rel="prefetch">).
    'build:manifest'(manifest) {
      for (const chunk of Object.values(manifest)) {
        const { assets } = chunk
        if (assets) chunk.assets = assets.filter((file) => !file.includes('counties.topo'))
      }
    }
  },
  vite: {
    plugins: [tailwindcss()],
    // Dev server only: DDEV serves it at weatherhub.ddev.site, which Vite's
    // host check would otherwise reject with 403.
    server: { allowedHosts: ['weatherhub.ddev.site'] }
  },
  nitro: {
    // Local only: the NestJS API listens on port 3001 (stage 0, task 8).
    devProxy: {
      '/api': { target: 'http://localhost:3001/api', changeOrigin: true }
    },
    // The footer links to Storybook, a separate static site that pack.sh adds
    // to the release under /storybook/: not a page of this app to prerender.
    prerender: { ignore: ['/storybook'] }
  }
})
