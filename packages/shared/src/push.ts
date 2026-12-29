import { z } from 'zod'
import { accountRefSchema } from './account.js'
import { languageSchema } from './places.js'
import { pushSettingsChangeSchema, pushSettingsSchema } from './push-settings.js'

/** So many bytes as base64url, which is how browsers write the keys. */
const base64url = (length: number) =>
  z
    .string()
    .length(length)
    .regex(/^[A-Za-z0-9_-]+$/)

/**
 * Where a push service takes messages for one browser, and the keys that only
 * this browser can open them with: `PushSubscription.toJSON()`.
 */
export const pushTargetSchema = z.object({
  endpoint: z.url({ protocol: /^https$/ }).max(1024),
  keys: z.object({
    /** The public key of the browser, 65 bytes. */
    p256dh: base64url(87),
    /** A secret shared with the browser, 16 bytes. */
    auth: base64url(22)
  })
})
export type PushTarget = z.infer<typeof pushTargetSchema>

/** The body of GET /api/account/push. */
export const pushStateSchema = z.object({
  /** What a browser needs to subscribe; null while the site sends no notifications. */
  publicKey: z.string().nullable(),
  /** Whether this device, that is this session, gets them. */
  on: z.boolean(),
  /** Whether another device of the account does. */
  elsewhere: z.boolean(),
  /** Null until they are first turned on or chosen: then as `firstPushSettings` has it. */
  settings: pushSettingsSchema.nullable()
})
export type PushState = z.infer<typeof pushStateSchema>

/** The body of PUT /api/account/push. */
export const pushOnSchema = accountRefSchema.extend({
  /** What the notifications are written in. */
  lang: languageSchema,
  target: pushTargetSchema
})
export type PushOn = z.infer<typeof pushOnSchema>

/** The body of POST /api/account/push/resume: what a browser is still subscribed to. */
export const pushResumeSchema = accountRefSchema.extend({
  /** The key it subscribed with. */
  publicKey: z.string().max(200),
  target: pushTargetSchema
})
export type PushResume = z.infer<typeof pushResumeSchema>

/** The body of PUT /api/push/address: a browser has changed its address by itself. */
export const pushMoveSchema = z.object({
  /** The address before; only that browser and we know it. */
  before: pushTargetSchema.shape.endpoint,
  target: pushTargetSchema
})
export type PushMove = z.infer<typeof pushMoveSchema>

/** The body of PUT /api/account/push/settings: what is left out stays as it is. */
export const pushSettingsSaveSchema = accountRefSchema.extend({
  settings: pushSettingsChangeSchema
})
export type PushSettingsSave = z.infer<typeof pushSettingsSaveSchema>

/**
 * What a push service delivers, in the format of Declarative Web Push: Safari
 * can show it by itself, elsewhere the service worker does.
 */
export interface PushMessage {
  /** Says that this is that format. */
  web_push: 8030
  notification: {
    title: string
    body: string
    lang: string
    /** The page a tap opens, as a whole address. */
    navigate: string
  }
}
