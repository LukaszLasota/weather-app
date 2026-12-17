// The conversation with the model: it may call the read-only repository
// tools for a few rounds, then writes the review. No network access here;
// the caller passes ask(), so the loop is unit-testable.

import { addUsage } from './lib.mjs'

const LAST_CALL_NOTE =
  '\n\n[The tool budget is used up. Write the review now with what you have; list what you could not check under **Not checked**.]'

/**
 * @param {{
 *   messages: object[],
 *   ask: (messages: object[], options: { toolChoice: 'auto' | 'none' | null }) => Promise<{
 *     content: string, reasoning: string, toolCalls: { id: string, name: string, arguments: string }[],
 *     usage: object | null }>,
 *   tools?: { run: (name: string, args: string) => string } | null,
 *   maxRounds?: number, maxCalls?: number, toolDeadline?: number,
 *   now?: () => number, log?: (line: string) => void
 * }} input
 *   toolChoice null means the request carries no tools; toolDeadline is the
 *   clock time after which the model gets no more tool rounds.
 * @returns {Promise<{ review: string, toolCalls: number, rounds: number, usage: object }>}
 */
export async function runReviewLoop({
  messages,
  ask,
  tools = null,
  maxRounds = 10,
  maxCalls = 40,
  toolDeadline = Number.POSITIVE_INFINITY,
  now = Date.now,
  log = () => {}
}) {
  const history = [...messages]
  let calls = 0
  let usage = {}
  const toolsLeft = (round) =>
    Boolean(tools) && round <= maxRounds && calls < maxCalls && now() < toolDeadline

  for (let round = 1; ; round++) {
    const allowTools = toolsLeft(round)
    const reply = await ask(history, { toolChoice: tools ? (allowTools ? 'auto' : 'none') : null })
    usage = addUsage(usage, reply.usage)
    if (!reply.toolCalls.length) {
      if (!reply.content) throw new Error('DeepSeek returned no review text')
      return { review: reply.content, toolCalls: calls, rounds: round, usage }
    }
    if (!allowTools) throw new Error('DeepSeek asked for tools after the tool budget was used up')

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
      if (calls >= maxCalls) content = 'error: the tool budget is used up'
      else {
        calls += 1
        log(`tool ${call.name} ${call.arguments.slice(0, 200)}`)
        content = tools.run(call.name, call.arguments)
      }
      history.push({ role: 'tool', tool_call_id: call.id, content })
    }
    if (!toolsLeft(round + 1)) history.at(-1).content += LAST_CALL_NOTE
  }
}
