import type { Language, PushMessage } from '@weatherhub/shared'

const TEST = {
  pl: { title: 'Powiadomienia działają', body: 'To próba wysłana ze strony twojego konta.' },
  en: { title: 'Notifications work', body: 'This is the test you sent from your account page.' }
}

/** The notification people send themselves to see whether it gets through. */
export const testMessage = (lang: Language, origin: string): PushMessage => ({
  web_push: 8030,
  notification: { ...TEST[lang], lang, navigate: `${origin}/${lang}/account/` }
})
