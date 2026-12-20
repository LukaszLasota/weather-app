import type { StorybookConfig } from 'storybook/internal/types'

// Storybook for the design system (Ui* components) and the climate views
// built on it. The Nuxt framework
// preset comes from @nuxtjs/storybook, so stories get the app's CSS, plugins
// (i18n, Pinia) and auto-imports.
const config: StorybookConfig = {
  stories: ['../app/components/ui/**/*.stories.ts', '../app/components/climate/**/*.stories.ts'],
  framework: { name: '@nuxtjs/storybook', options: {} },
  core: { disableTelemetry: true }
}

export default config
