// What a browser keeps for the time without a connection, apart from the app
// shell. Read by the service worker too (service-worker/sw.ts), so nothing here
// may import more.

/**
 * What our API says about a place anyone may ask about. Never an answer about
 * an account, nor a warning: an old list must not pass for "no warnings".
 */
const ANSWERS =
  /^\/api\/(?:forecast|climate|climate\/archive\/\d+|air|rivers\/nearest|places\/(?:nearest|\d+))$/

export const isKeptAnswer = (path: string) => ANSWERS.test(path)

/** Not a refusal, nor a page of something on the way. */
export const isWorthKeeping = ({ status, headers }: Response) =>
  status === 200 && /^application\/json\b/.test(headers.get('content-type') ?? '')

/** The code of a page; `.json` there says which build is the newest. */
export const isKeptFile = (path: string) => path.startsWith('/_nuxt/') && !path.endsWith('.json')

/** Where the answers are. Another number when one of them changes its shape: pages must not read the old. */
export const ANSWERS_CACHE = 'answers-1'

/** On an answer from what was kept: when that was (ms). Never on one from the API. */
export const KEPT_AT = 'x-kept-at'

/** Tells the service worker to forget the answers it has. */
export const FORGET_ANSWERS = 'forget-answers'
