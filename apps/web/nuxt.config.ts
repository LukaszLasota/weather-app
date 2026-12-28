import tailwindcss from '@tailwindcss/vite'
import { EARLY_TAP_SCRIPT } from './app/utils/early-tap'
import { INSTALL_SCRIPT } from './app/utils/install'
import { DASHBOARD_HINT_SCRIPT, NOW_HINT_SCRIPT, THEME_SCRIPT } from './app/utils/theme-script'

// Built as a static site (`nuxt generate`); the API is served under /api on the same host.
export default defineNuxtConfig({
  compatibilityDate: '2026-12-15',
  modules: [
    '@nuxt/eslint',
    '@nuxt/test-utils/module',
    '@nuxtjs/i18n',
    '@pinia/nuxt',
    '@vite-pwa/nuxt',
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
        { innerHTML: NOW_HINT_SCRIPT, tagPosition: 'head' },
        { innerHTML: DASHBOARD_HINT_SCRIPT, tagPosition: 'head' },
        { innerHTML: INSTALL_SCRIPT, tagPosition: 'head' },
        { innerHTML: EARLY_TAP_SCRIPT, tagPosition: 'head' }
      ],
      // Drawn by scripts/make-icons.mjs. iOS takes no icon from a manifest.
      link: [
        { rel: 'icon', type: 'image/png', sizes: '48x48', href: '/icons/icon-48.png' },
        { rel: 'icon', type: 'image/svg+xml', sizes: 'any', href: '/icons/icon.svg' },
        { rel: 'apple-touch-icon', href: '/icons/apple-touch-icon.png' }
      ]
    }
  },
  // Type-check the Storybook config too: preview runs in the app, main in Node;
  // the end-to-end tests run in Node as well.
  typescript: {
    tsConfig: { include: ['../.storybook/preview.ts'] },
    nodeTsConfig: { include: ['../.storybook/main.ts', '../e2e/**/*.ts'] }
  },
  // No page asks for data while it is prerendered, so there is nothing to
  // keep in a _payload.json that a visitor would fetch with every page.
  experimental: { payloadExtraction: false },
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
  // Only builds /sw.js, with the list of files to keep for a visit without a
  // connection. Our own code registers it (composables/useServiceWorker.ts)
  // and the manifests are files of public/, one for each language.
  pwa: {
    strategies: 'buildSW',
    manifest: false,
    injectRegister: false,
    client: { registerPlugin: false },
    // Not kept ahead: the map and the chart library, by their size.
    maximumFileSizeToCacheInBytes: 400_000,
    throwMaximumFileSizeToCacheInBytes: false,
    buildSW: {
      swSrc: './service-worker/sw.ts',
      globPatterns: ['{200,index}.html', '_i18n/**/*.json', '_nuxt/**/*.{js,css,woff2}'],
      globIgnores: ['_nuxt/{WeatherMap,maplibre}*'],
      // The names as the server has them (the module would drop ".html"), without
      // the file that tells an open page of a newer build.
      manifestTransforms: [
        (entries) => ({
          manifest: entries.filter(({ url }) => !url.endsWith('builds/latest.json')),
          warnings: []
        })
      ]
    }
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
