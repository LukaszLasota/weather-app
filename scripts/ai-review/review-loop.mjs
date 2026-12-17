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

/**
 * @param {{
 *   messages: object[],
 *   ask: (messages: object[], options: { toolChoice: 'auto' | 'none' | null,
 *     phase: 'investigate' | 'final' }) => Promise<{
 *     content: string, reasoning: string, toolCalls: { id: string, name: string, arguments: string }[],
 *     usage: object | null }>,
 *   tools?: { run: (name: string, args: string) => string } | null,
 *   maxRounds?: number, maxCalls?: number, maxOutputChars?: number, toolDeadline?: number,
 *   now?: () => number, log?: (line: string) => void
 * }} input
 *   toolChoice null means the request carries no tools; toolDeadline is the
 *   clock time after which no investigation round starts; maxOutputChars caps
 *   the tool results added to the context, so it cannot outgrow the window.
 * @returns {Promise<{ review: string, toolCalls: number, rounds: number, usage: object }>}
 */
export async function runReviewLoop({
  messages,
  ask,
  tools = null,
  maxRounds = 10,
  maxCalls = 40,
  maxOutputChars = 300_000,
  toolDeadline = Number.POSITIVE_INFINITY,
  now = Date.now,
  log = () => {}
}) {
  const history = [...messages]
  let calls = 0
  let outputChars = 0
  let usage = {}
  let investigating = Boolean(tools)
  const toolsLeft = (round) =>
    investigating &&
    round <= maxRounds &&
    calls < maxCalls &&
    outputChars < maxOutputChars &&
    now() < toolDeadline

  for (let round = 1; ; round++) {
    const allowTools = toolsLeft(round)
    const phase = allowTools ? 'investigate' : 'final'
    let reply
    try {
      reply = await ask(history, {
        toolChoice: tools ? (allowTools ? 'auto' : 'none') : null,
        phase
      })
    } catch (error) {
      // A failed investigation round after some tool calls (a timeout, say)
      // keeps what was gathered: go straight to the final request.
      if (phase !== 'investigate' || calls === 0) throw error
      log(`investigation round failed (${String(error.message).slice(0, 200)}); writing the review`)
      investigating = false
      history.at(-1).content += LAST_CALL_NOTE
      continue
    }
    usage = addUsage(usage, reply.usage)

    if (phase === 'final') {
      // A model may still ask for tools here; a review it wrote next to the
      // calls is used, the calls are not.
      if (!reply.content) {
        throw new Error(
          reply.toolCalls.length
            ? 'DeepSeek asked for tools after the tool budget was used up'
            : 'DeepSeek returned no review text'
        )
      }
      // Anything without the verdict line (tool calls written as text, a
      // half answer) is not a review and must not be posted as one.
      if (!VERDICT.test(reply.content)) throw new Error('the review has no **Verdict:** line')
      return { review: reply.content, toolCalls: calls, rounds: round, usage }
    }

    if (!reply.toolCalls.length) {
      // The model is done looking: its answer becomes notes for the final request.
      investigating = false
      // The reasoning closes the same tool-using turn, so it goes back too.
      history.push({
        role: 'assistant',
        content: reply.content,
        reasoning_content: reply.reasoning
      })
      history.push({ role: 'user', content: FINAL_REQUEST })
      continue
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
      if (calls >= maxCalls || outputChars >= maxOutputChars)
        content = 'error: the tool budget is used up'
      else {
        calls += 1
        // JSON keeps a newline in the arguments from starting a workflow command.
        log(`tool ${JSON.stringify(call.name)} ${JSON.stringify(call.arguments.slice(0, 200))}`)
        content = String(tools.run(call.name, call.arguments))
        outputChars += content.length
      }
      history.push({ role: 'tool', tool_call_id: call.id, content })
    }
    if (!toolsLeft(round + 1)) history.at(-1).content += LAST_CALL_NOTE
  }
}
