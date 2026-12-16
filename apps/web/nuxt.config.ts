import tailwindcss from '@tailwindcss/vite'

// Built as a static site (`nuxt generate`); the API is served under /api on the same host.
export default defineNuxtConfig({
  compatibilityDate: '2026-12-15',
  modules: ['@nuxt/eslint', '@nuxt/test-utils/module'],
  css: ['~/assets/css/main.css'],
  app: {
    head: {
      htmlAttrs: { lang: 'pl' },
      title: 'WeatherHub'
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
    }
  }
})
