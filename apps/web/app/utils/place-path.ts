/**
 * The address of a place page: /<locale>/place/<slug>. Built by hand (the
 * prefix strategy puts every page under its language): localePath() only
 * prefixes routes it knows, and a link must not depend on that.
 */
export function placePath(locale: string, slug: string): string {
  return `/${locale}/place/${slug}`
}

/** The climate page of a place, from its page's address. */
export function climatePath(placeAddress: string): string {
  return `${placeAddress}/climate`
}

/** The activity planner of a place, from its page's address. */
export function plannerPath(placeAddress: string): string {
  return `${placeAddress}/planner`
}
