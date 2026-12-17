// The conversation with the model, in two phases. Investigation: the model
// may call the read-only repository tools for a few rounds. Final: once it
// stops calling tools (or the budget is used up), it writes the review in a
// separate request, which the caller can run with deeper reasoning. No
// network access here; the caller passes ask(), so the loop is unit-testable.

import { addUsage } from './lib.mjs'

const LAST_CALL_NOTE =
  '\n\n[The tool budget is used up. Write the review now with what you have; list what you could not check under **Not checked**.]'

const FINAL_REQUEST =
  'The investigation is over. Write the final review now, in the required shape, starting with the **Verdict:** line. Use what the diff, the files and your tool results show; you may revise or drop points from your notes above. List what you could not check under **Not checked**.'

// "**Verdict:**" as asked, but also "**Verdict**:" or "## Verdict".
const VERDICT = /\*\*\s*Verdict\s*:?\s*\*\*|^#+\s*Verdict\b/im

const NOTES_REQUEST =
  'The investigation is over and no more tools can be called. Write your notes now: each problem you found with its evidence (file:line, what happens, on which input), and what you could not check. No verdict and no review format yet.'

/** The final request when a second, independent investigation ran too. */
const secondOpinion = (notes) =>
  `A second reviewer investigated the same pull request independently, with the same tools. Their notes are below. Treat them as leads, not facts: keep a point only if the diff, the files or your own tool results support it, and drop what you cannot confirm.\n\n<second-reviewer-notes>\n${notes}\n</second-reviewer-notes>\n\n`

// A dropped connection, a stream cut short or an overloaded API: worth one
// more try. undici reports its own header and body timeouts as "fetch
// failed" and "terminated" too, so callers limit retries by the clock.
const TRANSIENT =
  /terminated|ECONNRESET|ECONNREFUSED|EPIPE|EAI_AGAIN|socket hang up|other side closed|fetch failed|stream ended early|DeepSeek API error|insufficient_system_resource|HTTP (429|500|502|503|504)\b/i
const RETRY_DELAY_MS = 5_000

const defaultSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * ask(), tried once more after a transient error, a few seconds later (the
 * API may be throttling), and only while canRetry() allows.
 * @param {Ask} ask
 * @param {{ log?: (line: string) => void, canRetry?: () => boolean,
 *   sleep?: (ms: number) => Promise<void> }} [options]
 * @returns {Ask}
 */
export function withRetry(
  ask,
  { log = () => {}, canRetry = () => true, sleep = defaultSleep } = {}
) {
  return async (messages, options) => {
    try {
      return await ask(messages, options)
    } catch (error) {
      if (!TRANSIENT.test(String(error?.message)) || !canRetry()) throw error
      log(`${options.phase} request failed (${String(error.message).slice(0, 200)}); trying again`)
      // Jitter, so two parallel passes do not hit a throttled API together again.
      await sleep(RETRY_DELAY_MS + Math.floor(Math.random() * 3_000))
      // The wait itself may have used up the time the retry was allowed.
      if (!canRetry()) throw error
      return ask(messages, options)
    }
  }
}

/**
 * The history for a request after a budget or a failed round ended the
 * investigation: the last tool result tells the model the tools are done.
 * Copies, never mutates; a history without tool results is left as it is.
 */
function closedHistory(investigation) {
  const history = [...investigation.history]
  const last = history.at(-1)
  if (investigation.ended !== 'notes' && last?.role === 'tool')
    history[history.length - 1] = { ...last, content: `${last.content ?? ''}${LAST_CALL_NOTE}` }
  return history
}

/**
 * @typedef {{ content: string, reasoning: string,
 *   toolCalls: { id: string, name: string, arguments: string }[], usage: object | null }} Reply
 * @typedef {(messages: object[], options: { toolChoice: 'auto' | 'none' | null,
 *   phase: 'investigate' | 'final' }) => Promise<Reply>} Ask
 * @typedef {{ history: object[], calls: number, rounds: number, usage: object,
 *   ended: 'none' | 'notes' | 'budget' | 'failed', notes: string | null }} Investigation
 */

/**
 * The investigation: the model may call the tools for a few rounds. It ends
 * when the model stops calling tools (its answer is kept as notes), when a
 * budget is used up, or when a round fails after some calls (what was
 * gathered is kept). Without tools there is nothing to investigate.
 * @param {{ messages: object[], ask: Ask, tools?: { run: (name: string, args: string) => string } | null,
 *   maxRounds?: number, maxCalls?: number, maxOutputChars?: number, toolDeadline?: number,
 *   now?: () => number, sleep?: (ms: number) => Promise<void>, log?: (line: string) => void }} input
 *   toolDeadline is the clock time after which no round starts; maxOutputChars
 *   caps the tool results added to the context, so it cannot outgrow the window.
 *   A dropped request is retried only before toolDeadline, so a retry cannot
 *   eat the time the final review needs.
 * @returns {Promise<Investigation>}
 */
export async function investigate({
  messages,
  ask,
  tools = null,
  maxRounds = 10,
  maxCalls = 40,
  maxOutputChars = 300_000,
  toolDeadline = Number.POSITIVE_INFINITY,
  now = Date.now,
  sleep = defaultSleep,
  log = () => {}
}) {
  const history = [...messages]
  const state = { history, calls: 0, rounds: 0, usage: {}, ended: 'none', notes: null }
  if (!tools) return state
  const request = withRetry(ask, { log, canRetry: () => now() < toolDeadline, sleep })
  let outputChars = 0
  const toolsLeft = (round) =>
    round <= maxRounds &&
    state.calls < maxCalls &&
    outputChars < maxOutputChars &&
    now() < toolDeadline

  for (let round = 1; ; round++) {
    if (!toolsLeft(round)) {
      // Ended by a budget before this round. writeReview tells the model.
      return { ...state, ended: 'budget' }
    }
    let reply
    try {
      state.rounds += 1
      reply = await request(history, { toolChoice: 'auto', phase: 'investigate' })
    } catch (error) {
      // A failed round after some tool calls (a timeout, say) keeps what was gathered.
      if (state.calls === 0) throw error
      log(`investigation round failed (${String(error.message).slice(0, 200)}); writing the review`)
      return { ...state, ended: 'failed' }
    }
    state.usage = addUsage(state.usage, reply.usage)

    if (!reply.toolCalls.length) {
      // The model is done looking. The reasoning closes the same tool-using
      // turn, so it goes back too.
      history.push({
        role: 'assistant',
        content: reply.content,
        reasoning_content: reply.reasoning
      })
      return { ...state, ended: 'notes', notes: reply.content }
    }

    // The reasoning goes back with the tool calls: the API requires it
    // within one tool-using turn.
    history.push({
      role: 'assistant',
      content: reply.content,
      reasoning_content: reply.reasoning,
      tool_calls: reply.toolCalls.map(({ id, name, arguments: args }) => ({
        id,
        type: 'function',
        function: { name, arguments: args }
      }))
    })
    // Every call gets an answer, also those past the budget.
    for (const call of reply.toolCalls) {
      let content
      if (state.calls >= maxCalls || outputChars >= maxOutputChars)
        content = 'error: the tool budget is used up'
      else {
        state.calls += 1
        // JSON keeps a newline in the arguments from starting a workflow command.
        log(`tool ${JSON.stringify(call.name)} ${JSON.stringify(call.arguments.slice(0, 200))}`)
        content = String(tools.run(call.name, call.arguments))
        outputChars += content.length
      }
      history.push({ role: 'tool', tool_call_id: call.id, content })
    }
  }
}

/**
 * The notes of an investigation: its last answer, or, when a budget or a
 * failed round ended it, one more request (without tools) for them.
 * @param {Investigation} investigation
 * @param {{ ask: Ask, log?: (line: string) => void, sleep?: (ms: number) => Promise<void>,
 *   canRetry?: () => boolean }} options
 * @returns {Promise<{ notes: string, usage: object, rounds: number }>}
 */
export async function notesOf(
  investigation,
  { ask, log = () => {}, sleep = defaultSleep, canRetry = () => true }
) {
  if (investigation.ended === 'notes' && investigation.notes?.trim())
    return { notes: investigation.notes, usage: investigation.usage, rounds: investigation.rounds }
  // The notes request replaces the "write the review now" note.
  const reply = await withRetry(ask, { log, sleep, canRetry })(
    [...investigation.history, { role: 'user', content: NOTES_REQUEST }],
    { toolChoice: 'none', phase: 'investigate' }
  )
  if (!reply.content?.trim()) throw new Error('the second investigation wrote no notes')
  return {
    notes: reply.content,
    usage: addUsage(investigation.usage, reply.usage),
    rounds: investigation.rounds + 1
  }
}

/**
 * The final review, written in a separate request (the caller can give it
 * deeper reasoning), from an investigation and, optionally, the notes of a
 * second, independent one.
 * @param {Investigation} investigation
 * @param {{ ask: Ask, tools?: boolean, secondNotes?: string | null,
 *   log?: (line: string) => void, sleep?: (ms: number) => Promise<void> }} options
 * @returns {Promise<{ review: string, toolCalls: number, rounds: number, usage: object }>}
 */
export async function writeReview(
  investigation,
  { ask, tools = false, secondNotes = null, log = () => {}, sleep = defaultSleep }
) {
  const history = closedHistory(investigation)
  const lead = secondNotes ? secondOpinion(secondNotes) : ''
  if (investigation.ended === 'notes' || lead)
    history.push({ role: 'user', content: lead + FINAL_REQUEST })
  const reply = await withRetry(ask, { log, sleep })(history, {
    toolChoice: tools ? 'none' : null,
    phase: 'final'
  })
  const usage = addUsage(investigation.usage, reply.usage)
  // A model may still ask for tools here; a review it wrote next to the
  // calls is used, the calls are not.
  if (!reply.content) {
    throw new Error(
      reply.toolCalls.length
        ? 'DeepSeek asked for tools after the tool budget was used up'
        : 'DeepSeek returned no review text'
    )
  }
  // Anything without the verdict line (tool calls written as text, a half
  // answer) is not a review and must not be posted as one.
  if (!VERDICT.test(reply.content)) throw new Error('the review has no **Verdict:** line')
  return {
    review: reply.content,
    toolCalls: investigation.calls,
    rounds: investigation.rounds + 1,
    usage
  }
}

/**
 * One investigation, then the final review.
 * @param {Parameters<typeof investigate>[0]} input
 */
export async function runReviewLoop(input) {
  const investigation = await investigate(input)
  return writeReview(investigation, {
    ask: input.ask,
    tools: Boolean(input.tools),
    log: input.log,
    sleep: input.sleep
  })
}

/**
 * Two independent investigations in parallel, then one final review that
 * gets the second one's notes as leads. The notes request is skipped when it would leave the final review
 * less than finalNeedsMs before runDeadline, and a failed investigation or
 * notes request leaves a single-pass review.
 * @param {Parameters<typeof investigate>[0] & { runDeadline?: number, notesNeedMs?: number,
 *   finalNeedsMs?: number }} input
 * @returns {Promise<{ review: string, toolCalls: number, rounds: number, usage: object,
 *   passes: 1 | 2, note: string | null }>}
 */
export async function reviewTwice({
  runDeadline = Number.POSITIVE_INFINITY,
  notesNeedMs = 0,
  finalNeedsMs = 0,
  ...input
}) {
  const now = input.now ?? Date.now
  const log = input.log ?? (() => {})
  const settled = await Promise.allSettled([
    investigate({ ...input, log: (line) => log(`[A] ${line}`) }),
    investigate({ ...input, log: (line) => log(`[B] ${line}`) })
  ])
  const done = settled.filter((s) => s.status === 'fulfilled').map((s) => s.value)
  if (done.length === 0) throw settled[0].reason
  const options = { ask: input.ask, tools: true, log, sleep: input.sleep }
  if (done.length === 1) {
    const reason = settled.find((s) => s.status === 'rejected').reason
    log(
      `One investigation failed (${String(reason?.message).slice(0, 200)}); reviewing with the other.`
    )
    const result = await writeReview(done[0], options)
    return { ...result, passes: 1, note: 'second pass failed' }
  }

  // The deeper pass (more tool calls) writes the review, the other gives
  // notes. Short of time for a notes request, a pass with notes ready gives
  // them instead, so the review still gets both.
  const notesReady = (pass) => pass.ended === 'notes' && Boolean(pass.notes?.trim())
  const timeForNotes = () => now() + notesNeedMs + finalNeedsMs <= runDeadline
  done.sort((a, b) => b.calls - a.calls)
  let [main, other] = done
  if (!notesReady(other) && !timeForNotes() && notesReady(main)) [main, other] = [other, main]
  let second = null
  let note = null
  if (!notesReady(other) && !timeForNotes()) {
    note = 'second notes skipped, short of time'
    log('Too little time left for the second notes; reviewing with one pass.')
  } else {
    try {
      // A retry of the notes request, too, must leave the final its time.
      second = await notesOf(other, { ...options, canRetry: timeForNotes })
    } catch (error) {
      note = 'second notes failed'
      log(
        `The second notes failed (${String(error.message).slice(0, 200)}); reviewing with one pass.`
      )
    }
  }
  const result = await writeReview(main, { ...options, secondNotes: second?.notes ?? null })
  // Every request made is counted, also the second pass's when its notes were not used.
  return {
    review: result.review,
    toolCalls: result.toolCalls + other.calls,
    rounds: result.rounds + (second?.rounds ?? other.rounds),
    usage: addUsage(result.usage, second?.usage ?? other.usage),
    passes: 2,
    note
  }
}
