import { z } from 'zod'

/** The body of GET /api/account: the person who is signed in. */
export const accountSchema = z.object({
  id: z.string().min(1),
  name: z.string(),
  email: z.string(),
  /** An address on our own server, or null: the front shows initials then. */
  image: z.string().nullable(),
  createdAt: z.iso.datetime()
})
export type Account = z.infer<typeof accountSchema>

/** The body of GET /api/account/options: the ways to sign in that work now. */
export const accountOptionsSchema = z.object({
  password: z.boolean(),
  google: z.boolean(),
  github: z.boolean()
})
export type AccountOptions = z.infer<typeof accountOptionsSchema>
