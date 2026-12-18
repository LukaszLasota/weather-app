import type { StorybookConfig } from 'storybook/internal/types'

// Storybook for the design system only (Ui* components). The Nuxt framework
// preset comes from @nuxtjs/storybook, so stories get the app's CSS, plugins
// (i18n, Pinia) and auto-imports.
const config: StorybookConfig = {
  stories: ['../app/components/ui/**/*.stories.ts'],
  framework: { name: '@nuxtjs/storybook', options: {} },
  core: { disableTelemetry: true }
}

export default config
