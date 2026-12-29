import type { StorybookConfig } from 'storybook/internal/types'

// Storybook for the design system (Ui* components) and the views built on it (without the WebGL map itself). The Nuxt framework
// preset comes from @nuxtjs/storybook, so stories get the app's CSS, plugins
// (i18n, Pinia) and auto-imports.
const config: StorybookConfig = {
  stories: [
    '../app/components/ui/**/*.stories.ts',
    '../app/components/account/**/*.stories.ts',
    '../app/components/climate/**/*.stories.ts',
    '../app/components/dashboard/**/*.stories.ts',
    '../app/components/map/**/*.stories.ts',
    '../app/components/place/**/*.stories.ts',
    '../app/components/planner/**/*.stories.ts'
  ],
  framework: { name: '@nuxtjs/storybook', options: {} },
  core: { disableTelemetry: true }
}

export default config
