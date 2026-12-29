/**
 * The push services of the browsers: Chrome and those built on it, Firefox,
 * Safari, Edge. A browser tells us where to send, and anyone can say anything
 * in its place, so our server sends to no other address.
 */
const SERVICES = [
  /^fcm\.googleapis\.com$/,
  // Chrome's, before a change reaches the one above.
  /^jmt17\.google\.com$/,
  /^updates\.push\.services\.mozilla\.com$/,
  /^(?:[a-z0-9-]+\.)+push\.apple\.com$/,
  /^(?:[a-z0-9-]+\.)+notify\.windows\.com$/
]

/** The host of the push service an address belongs to; null when it is none we know. */
export function pushServiceOf(endpoint: string): string | null {
  const url = URL.parse(endpoint)
  if (url?.protocol !== 'https:' || url.port || url.username || url.password) return null
  return SERVICES.some((service) => service.test(url.hostname)) ? url.hostname : null
}
