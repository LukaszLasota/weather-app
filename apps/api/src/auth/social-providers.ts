import type { OAuth2Tokens, OAuth2UserInfo } from 'better-auth/oauth2'
import { github, google } from 'better-auth/social-providers'
import { and, eq } from 'drizzle-orm'
import type { MySql2Database } from 'drizzle-orm/mysql2'
import { users } from '../db/schema.js'
import type { AuthConfig } from './auth-config.js'
import { logAuth } from './auth-log.js'
import { noteInFlow, refuseWhenOver } from './sign-in-flow.js'

type Found<Profile> = { user: OAuth2UserInfo; data: Profile } | null
type AskProvider<Profile> = (tokens: OAuth2Tokens) => Promise<Found<Profile>>

const MAX_NAME_LENGTH = 100

/** Google and GitHub, each only with credentials, for Better Auth's `socialProviders`. */
export function socialProviders(
  { google: atGoogle, github: atGitHub }: AuthConfig,
  db: MySql2Database
) {
  const common = {
    // Someone with two accounts there chooses each time.
    prompt: 'select_account' as const,
    // It would sign people in without the state that ties a sign-in to its browser.
    disableIdTokenSignIn: true
  }
  return {
    ...(atGoogle && {
      google: {
        ...atGoogle,
        ...common,
        includeGrantedScopes: false,
        getUserInfo: confirmed((tokens) => google(atGoogle).getUserInfo(tokens), db)
      }
    }),
    ...(atGitHub && {
      github: {
        ...atGitHub,
        ...common,
        // The public profile needs no scope.
        disableDefaultScope: true,
        scope: ['user:email'],
        getUserInfo: confirmed((tokens) => github(atGitHub).getUserInfo(tokens), db)
      }
    })
  }
}

/**
 * Lets only someone with a confirmed address through, before Better Auth
 * looks for an account or writes a row. An unconfirmed one proves nothing
 * about who the person is.
 *
 * A registration with a password that still waits for the same address to be
 * confirmed goes: whoever started it never showed that the address is theirs,
 * and must not end up with a password to this person's account.
 */
function confirmed<Profile>(ask: AskProvider<Profile>, db: MySql2Database): AskProvider<Profile> {
  return async (tokens) => {
    try {
      const found = await ask(tokens)
      if (!found) return null
      const { name, email, emailVerified, image } = found.user
      if (!email || emailVerified !== true) {
        noteInFlow({ unconfirmed: true })
        return null
      }
      refuseWhenOver()
      await db
        .delete(users)
        .where(and(eq(users.email, email.toLowerCase()), eq(users.emailVerified, false)))
      noteInFlow({ picture: image })
      // No image: it would be the provider's address, and pages must not call there.
      return { user: { name: shownName(name, email), email, emailVerified }, data: found.data }
    } catch (error) {
      // Null instead, so the person still returns to the page they came from.
      logAuth('error', 'A provider did not say who signed in', error)
      return null
    }
  }
}

function shownName(name: string | undefined, email: string): string {
  const given = name?.trim() || email.slice(0, email.lastIndexOf('@'))
  return [...given].slice(0, MAX_NAME_LENGTH).join('')
}
