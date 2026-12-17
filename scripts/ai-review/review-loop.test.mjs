import { test } from 'node:test'
import assert from 'node:assert/strict'
import { runReviewLoop } from './review-loop.mjs'

const reply = (content, toolCalls = [], usage = null) => ({
  content,
  reasoning: toolCalls.length ? 'why' : '',
  toolCalls,
  usage
})
const callOf = (id, path = 'a.ts') => ({
  id,
  name: 'read_file',
  arguments: JSON.stringify({ path })
})
const REVIEW = '**Verdict:** approve'

// A scripted model: returns the replies in order and records each request.
function fakeAsk(replies) {
  const requests = []
  const ask = async (messages, options) => {
    requests.push({ messages: structuredClone(messages), options })
    const next = replies.shift()
    if (!next) throw new Error('no more replies')
    return next
  }
  return { ask, requests }
}

const tools = { run: (name, args) => `${name} ${args}` }
const start = [{ role: 'user', content: 'review' }]
const choices = (requests) => requests.map((r) => `${r.options.phase}:${r.options.toolChoice}`)

test('without tools one final request writes the review and no tools are offered', async () => {
  const { ask, requests } = fakeAsk([reply(REVIEW, [], { prompt_tokens: 5 })])
  const result = await runReviewLoop({ messages: start, ask })
  assert.deepEqual(result, { review: REVIEW, toolCalls: 0, rounds: 1, usage: { prompt_tokens: 5 } })
  assert.deepEqual(choices(requests), ['final:null'])
})

test('tool calls are answered in order with the reasoning, then a final request writes the review', async () => {
  const { ask, requests } = fakeAsk([
    reply('', [callOf('c1'), callOf('c2', 'b.ts')], { prompt_tokens: 10 }),
    reply('notes: a.ts looks fine', [], { prompt_tokens: 20 }),
    reply(REVIEW, [], { prompt_tokens: 30 })
  ])
  const result = await runReviewLoop({ messages: start, ask, tools })
  assert.equal(result.review, REVIEW)
  assert.equal(result.toolCalls, 2)
  assert.equal(result.rounds, 3)
  assert.deepEqual(result.usage, { prompt_tokens: 60 })
  assert.deepEqual(choices(requests), ['investigate:auto', 'investigate:auto', 'final:none'])
  assert.deepEqual(requests[1].messages.slice(1), [
    {
      role: 'assistant',
      content: '',
      reasoning_content: 'why',
      tool_calls: [
        {
          id: 'c1',
          type: 'function',
          function: { name: 'read_file', arguments: '{"path":"a.ts"}' }
        },
        {
          id: 'c2',
          type: 'function',
          function: { name: 'read_file', arguments: '{"path":"b.ts"}' }
        }
      ]
    },
    { role: 'tool', tool_call_id: 'c1', content: 'read_file {"path":"a.ts"}' },
    { role: 'tool', tool_call_id: 'c2', content: 'read_file {"path":"b.ts"}' }
  ])
  const final = requests[2].messages
  assert.deepEqual(final.at(-2), {
    role: 'assistant',
    content: 'notes: a.ts looks fine',
    reasoning_content: ''
  })
  assert.deepEqual(
    final.map((m) => m.role),
    ['user', 'assistant', 'tool', 'tool', 'assistant', 'user']
  )
  assert.equal(final.at(-1).role, 'user')
  assert.match(final.at(-1).content, /Write the final review now/)
  // The caller's messages stay untouched.
  assert.equal(start.length, 1)
})

test('past the call budget the rest get an error, the model is told, and the final request follows', async () => {
  const { ask, requests } = fakeAsk([
    reply('', [callOf('c1'), callOf('c2'), callOf('c3')]),
    reply(REVIEW)
  ])
  const result = await runReviewLoop({ messages: start, ask, tools, maxCalls: 2 })
  assert.equal(result.toolCalls, 2)
  const answers = requests[1].messages.filter((m) => m.role === 'tool')
  assert.match(answers[2].content, /^error: the tool budget is used up/)
  assert.match(answers[2].content, /Write the review now/)
  assert.deepEqual(choices(requests), ['investigate:auto', 'final:none'])
})

test('the round limit and the deadline also end the investigation', async () => {
  const rounds = fakeAsk([reply('', [callOf('c1')]), reply('', [callOf('c2')]), reply(REVIEW)])
  await runReviewLoop({ messages: start, ask: rounds.ask, tools, maxRounds: 2 })
  assert.deepEqual(choices(rounds.requests), ['investigate:auto', 'investigate:auto', 'final:none'])

  let clock = 0
  const timed = fakeAsk([reply('', [callOf('c1')]), reply(REVIEW)])
  await runReviewLoop({
    messages: start,
    ask: async (messages, options) => {
      clock += 100
      return timed.ask(messages, options)
    },
    tools,
    toolDeadline: 50,
    now: () => clock
  })
  assert.deepEqual(choices(timed.requests), ['investigate:auto', 'final:none'])
  assert.match(timed.requests[1].messages.at(-1).content, /Write the review now/)
})

test('the tool output cap ends the investigation', async () => {
  const big = { run: () => 'x'.repeat(60) }
  const { ask, requests } = fakeAsk([
    reply('', [callOf('c1'), callOf('c2'), callOf('c3')]),
    reply(REVIEW)
  ])
  const result = await runReviewLoop({ messages: start, ask, tools: big, maxOutputChars: 100 })
  assert.equal(result.toolCalls, 2)
  const answers = requests[1].messages.filter((m) => m.role === 'tool')
  assert.match(answers[2].content, /^error: the tool budget is used up/)
  assert.deepEqual(choices(requests), ['investigate:auto', 'final:none'])
})

test('a final answer with a review next to late tool calls is used', async () => {
  const { ask } = fakeAsk([reply('', [callOf('c1')]), reply(REVIEW, [callOf('c2')])])
  const result = await runReviewLoop({ messages: start, ask, tools, maxRounds: 1 })
  assert.equal(result.review, REVIEW)
  assert.equal(result.toolCalls, 1)
})

test('a final answer without a verdict, with only tool calls, or empty fails the run', async () => {
  const textCalls = fakeAsk([reply('<tool_calls>{"name":"read_file"}</tool_calls>')])
  await assert.rejects(
    runReviewLoop({ messages: start, ask: textCalls.ask }),
    /no \*\*Verdict:\*\* line/
  )
  const late = fakeAsk([reply('', [callOf('c1')]), reply('', [callOf('c2')])])
  await assert.rejects(
    runReviewLoop({ messages: start, ask: late.ask, tools, maxRounds: 1 }),
    /after the tool budget/
  )
  const empty = fakeAsk([reply('')])
  await assert.rejects(runReviewLoop({ messages: start, ask: empty.ask }), /no review text/)
})

test('logged tool calls stay on one line', async () => {
  const lines = []
  const { ask } = fakeAsk([
    reply('', [
      { id: 'c1', name: 'read_file\n::error::x', arguments: '{"path":"a\\n::add-mask::y"}' }
    ]),
    reply('done'),
    reply(REVIEW)
  ])
  await runReviewLoop({ messages: start, ask, tools, log: (line) => lines.push(line) })
  assert.equal(lines.length, 1)
  assert.ok(!lines[0].includes('\n'))
})

test('the verdict line may use other common spellings', async () => {
  for (const text of ['**Verdict**: approve', '## Verdict\napprove', '**verdict:** approve']) {
    const { ask } = fakeAsk([reply(text)])
    assert.equal((await runReviewLoop({ messages: start, ask })).review, text)
  }
})

test('a failed investigation round after tool calls goes on to the final request', async () => {
  const lines = []
  const { ask, requests } = fakeAsk([
    reply('', [callOf('c1')]),
    new Error('The operation was aborted due to timeout'),
    reply(REVIEW)
  ])
  const failing = async (messages, options) => {
    const result = await ask(messages, options)
    if (result instanceof Error) throw result
    return result
  }
  const result = await runReviewLoop({
    messages: start,
    ask: failing,
    tools,
    log: (line) => lines.push(line)
  })
  assert.equal(result.review, REVIEW)
  assert.deepEqual(choices(requests), ['investigate:auto', 'investigate:auto', 'final:none'])
  assert.match(requests[2].messages.at(-1).content, /Write the review now/)
  assert.match(lines.at(-1), /investigation round failed \(The operation was aborted/)
})

test('a failed first investigation round, before any tool call, fails the run', async () => {
  const { ask } = fakeAsk([])
  await assert.rejects(runReviewLoop({ messages: start, ask, tools }), /no more replies/)
})
