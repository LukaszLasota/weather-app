import type { z } from 'zod'

/** The entries of a source's list that could be read. */
export interface ParsedList<T> {
  entries: T[]
  /** Entries left out, as their shape was not the one we know. */
  skipped: number
  /** The fields that were wrong in them, for the log. */
  wrongFields: string[]
}

/**
 * Reads each entry on its own: one we cannot read must not hide the others.
 * Of two entries with the same id the last one stays.
 */
export function parseList<T extends { id: string }>(
  raw: readonly unknown[],
  schema: z.ZodType<T>
): ParsedList<T> {
  const parsed: T[] = []
  const wrongFields = new Set<string>()
  for (const entry of raw) {
    const { success, data, error } = schema.safeParse(entry)
    if (success) parsed.push(data)
    else for (const { path } of error.issues) wrongFields.add(String(path[0] ?? 'entry'))
  }
  return {
    entries: [...new Map(parsed.map((entry) => [entry.id, entry])).values()],
    skipped: raw.length - parsed.length,
    wrongFields: [...wrongFields]
  }
}
