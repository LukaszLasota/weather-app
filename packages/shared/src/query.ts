import { z } from 'zod'

// Express gives a query value as a string, an array (?a=1&a=2) or an object
// (?a[b]=1). Only a plain decimal string is a number here: z.coerce would turn
// "" into 0 (a forecast for 0,0) and accept "1e1" or "0x10".
// The length cap keeps a megabyte of digits out of the regex and Number().
const decimal = z
  .string()
  .trim()
  .max(32)
  .regex(/^-?\d+(\.\d+)?$/, 'Expected a decimal number')
  // + 0 turns "-0" into 0.
  .transform((value) => Number(value) + 0)

/** A latitude from a query string, -90 to 90. */
export const latitudeParam = decimal.pipe(z.number().min(-90).max(90))

/** A longitude from a query string, -180 to 180. */
export const longitudeParam = decimal.pipe(z.number().min(-180).max(180))
