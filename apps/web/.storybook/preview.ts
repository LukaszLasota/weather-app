import type { Decorator, Preview } from '@storybook/vue3-vite'
import { useSettingsStore } from '~/stores/settings'

// Toolbar switch for the colour theme. It sets the theme in the settings
// store, as the app's toggle does; the theme plugin then puts the "dark" class
// on <html> (setting the class directly would be undone by the plugin).
const withTheme: Decorator = (story, context) => {
  useSettingsStore().theme = context.globals.theme === 'dark' ? 'dark' : 'light'
  return story()
}

const preview: Preview = {
  globalTypes: {
    theme: {
      description: 'Colour theme',
      toolbar: {
        title: 'Theme',
        icon: 'mirror',
        items: [
          { value: 'light', title: 'Light' },
          { value: 'dark', title: 'Dark' }
        ],
        dynamicTitle: true
      }
    }
  },
  initialGlobals: { theme: 'light' },
  decorators: [withTheme],
  parameters: {
    backgrounds: { disable: true },
    layout: 'padded'
  }
}

export default preview
