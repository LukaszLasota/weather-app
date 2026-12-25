import type { Mail } from './mail-sender.js'
import type { Language } from './sign-in-pages.js'

/**
 * `confirm`: is this address yours; `exists`: someone signed up with an
 * address that has an account; `reset`: a new password; `changed`: there is one.
 */
export type AccountMail = { to: string; lang: Language } & (
  { kind: 'exists' } | { kind: 'changed' } | { kind: 'confirm' | 'reset'; token: string }
)

interface Texts {
  subject: string
  before: string
  link: string
  after: string
}

const TEXTS: Record<Language, Record<AccountMail['kind'], Texts>> = {
  pl: {
    confirm: {
      subject: 'Potwierdź adres e-mail w WeatherHub',
      before:
        'Ktoś, pewnie Ty, założył na ten adres konto w WeatherHub. Aby zacząć z niego korzystać, otwórz link i wpisz hasło podane przy rejestracji. Link działa 24 godziny.',
      link: 'Potwierdź adres',
      after:
        'To nie Ty? Nic nie rób. Bez potwierdzenia nikt się na to konto nie zaloguje, a po 7 dniach samo zniknie.'
    },
    exists: {
      subject: 'Masz już konto w WeatherHub',
      before:
        'Ktoś, pewnie Ty, próbował założyć na ten adres konto w WeatherHub, ale ono już istnieje. Zaloguj się tak jak dotąd albo ustaw nowe hasło na stronie logowania.',
      link: 'Przejdź do logowania',
      after: 'To nie Ty? Nic nie rób. Na Twoim koncie nic się nie zmieniło.'
    },
    reset: {
      subject: 'Nowe hasło do WeatherHub',
      before:
        'Ktoś, pewnie Ty, poprosił o nowe hasło do konta w WeatherHub na ten adres. Aby je ustawić, otwórz link. Działa godzinę i tylko raz, a zmiana wyloguje wszystkie urządzenia.',
      link: 'Ustaw nowe hasło',
      after: 'To nie Ty? Nic nie rób. Dotychczasowy sposób logowania działa dalej.'
    },
    changed: {
      subject: 'W WeatherHub ustawiono nowe hasło',
      before:
        'Na koncie w WeatherHub z tym adresem ustawiono właśnie nowe hasło, a wszystkie urządzenia zostały wylogowane. Jeśli to Ty, nie musisz nic robić.',
      link: 'Ustaw nowe hasło',
      after:
        'To nie Ty? Ktoś ma dostęp do Twojej poczty. Zmień najpierw hasło do poczty, a potem pod tym linkiem hasło do WeatherHub.'
    }
  },
  en: {
    confirm: {
      subject: 'Confirm your e-mail address for WeatherHub',
      before:
        'Someone, probably you, opened a WeatherHub account with this address. To start using it, open the link and enter the password you chose. The link works for 24 hours.',
      link: 'Confirm the address',
      after:
        'Not you? Do nothing. Nobody can sign in to this account until the address is confirmed, and it disappears after 7 days.'
    },
    exists: {
      subject: 'You already have a WeatherHub account',
      before:
        'Someone, probably you, tried to open a WeatherHub account with this address, but there is one already. Sign in the way you did before, or set a new password on the sign-in page.',
      link: 'Go to the sign-in page',
      after: 'Not you? Do nothing. Nothing has changed in your account.'
    },
    reset: {
      subject: 'A new password for WeatherHub',
      before:
        'Someone, probably you, asked for a new password for the WeatherHub account with this address. To set it, open the link. It works for an hour and only once, and the change signs out every device.',
      link: 'Set a new password',
      after: 'Not you? Do nothing. You can still sign in the way you did before.'
    },
    changed: {
      subject: 'A new password was set in WeatherHub',
      before:
        'A new password has just been set for the WeatherHub account with this address, and every device has been signed out. If it was you, there is nothing to do.',
      link: 'Set a new password',
      after:
        'Not you? Someone can read your mail. Change the password of your mailbox first, and then, with this link, the one of WeatherHub.'
    }
  }
}

/** Nothing in it comes from a form: strangers could write to people through us. */
export function composeMail(mail: AccountMail, origin: string): Mail {
  const { subject, before, link, after } = TEXTS[mail.lang][mail.kind]
  const url = `${origin}/${mail.lang}/account/${pageOf(mail)}`
  return {
    to: mail.to,
    subject,
    text: `${before}\n\n${link}: ${url}\n\n${after}\n\nWeatherHub\n${origin}/\n`,
    html: `<!DOCTYPE html>
<html lang="${mail.lang}">
<head><meta charset="utf-8"><title>${subject}</title></head>
<body>
<p>${before}</p>
<p><a href="${url}">${link}</a></p>
<p>${after}</p>
<p><a href="${origin}/">WeatherHub</a></p>
</body>
</html>
`
  }
}

/**
 * The token goes after the `#`: browsers do not send that part, so it reaches
 * no log, and a program that opens the links of a mail does not use it up.
 */
function pageOf(mail: AccountMail): string {
  if (mail.kind === 'exists') return 'sign-in/'
  if (mail.kind === 'changed') return 'forgot/'
  const token = encodeURIComponent(mail.token)
  return `${mail.kind === 'confirm' ? 'confirm' : 'new-password'}/#token=${token}`
}
