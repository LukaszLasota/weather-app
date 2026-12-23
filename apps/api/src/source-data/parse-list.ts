import type { z } from 'zod'

/** The entries of a source's list that could be read. */
export interface ParsedList<T> {
  entries: T[]
  /** Entries left out, as their shape was not the one we know. */
  skipped: number
  /** Entries kept although a field that matters could not be read. */
  partial: number
  /** The fields that were wrong in both, for the log. */
  wrongFields: string[]
}

/**
 * Reads each entry on its own: one we cannot read must not hide the others.
 * Of two entries with the same id the last one stays. `missingIn` names the
 * field an entry was kept without, if there is one.
 */
export function parseList<T extends { id: string | number }>(
  raw: readonly unknown[],
  schema: z.ZodType<T>,
  missingIn: (entry: T, raw: unknown) => string | null = () => null
): ParsedList<T> {
  const parsed: T[] = []
  let partial = 0
  const wrongFields = new Set<string>()
  for (const entry of raw) {
    const { success, data, error } = schema.safeParse(entry)
    if (!success) {
      for (const { path } of error.issues) wrongFields.add(String(path[0] ?? 'entry'))
      continue
    }
    parsed.push(data)
    const missing = missingIn(data, entry)
    if (missing) {
      partial++
      wrongFields.add(missing)
    }
  }
  return {
    entries: [...new Map(parsed.map((entry) => [entry.id, entry])).values()],
    skipped: raw.length - parsed.length,
    partial,
    wrongFields: [...wrongFields]
  }
}
