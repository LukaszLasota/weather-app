import { z } from 'zod'
import { MAX_SAVED_PLACES } from './limits.js'
import { MAX_PLACE_ID } from './places.js'
import { WEATHER_KINDS } from './push-weather.js'
import { warningLevelSchema } from './warnings.js'

/** Of tomorrow, in one message in the evening. */
const weather = z
  .array(z.enum(WEATHER_KINDS))
  .max(WEATHER_KINDS.length)
  .refine((kinds) => new Set(kinds).size === kinds.length, { message: 'Each kind once' })

/** What someone gets notifications about, the same on every device of theirs. */
export const pushSettingsSchema = z.object({
  /** The ids of places from "my places"; one that is no longer there counts for nothing. */
  places: z
    .array(z.number().int().min(1).max(MAX_PLACE_ID))
    .max(MAX_SAVED_PLACES)
    .refine((ids) => new Set(ids).size === ids.length, { message: 'Each place once' }),
  /** The lowest level of IMGW's warnings to send; null for none at all. */
  warnings: warningLevelSchema.nullable(),
  /** Missing in what was saved before there were any. */
  weather: weather.default([])
})
export type PushSettings = z.infer<typeof pushSettingsSchema>

/** What was changed of them; a default would change what is left out. */
export const pushSettingsChangeSchema = pushSettingsSchema.extend({ weather }).partial()
export type PushSettingsChange = z.infer<typeof pushSettingsChangeSchema>
