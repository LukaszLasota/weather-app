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

test('without tools the first answer is the review and no tools are offered', async () => {
  const { ask, requests } = fakeAsk([reply('**Verdict:** approve', [], { prompt_tokens: 5 })])
  const result = await runReviewLoop({ messages: start, ask })
  assert.deepEqual(result, {
    review: '**Verdict:** approve',
    toolCalls: 0,
    rounds: 1,
    usage: { prompt_tokens: 5 }
  })
  assert.equal(requests[0].options.toolChoice, null)
})

test('tool calls are answered in order, with the reasoning sent back', async () => {
  const { ask, requests } = fakeAsk([
    reply('', [callOf('c1'), callOf('c2', 'b.ts')], { prompt_tokens: 10 }),
    reply('done', [], { prompt_tokens: 20 })
  ])
  const result = await runReviewLoop({ messages: start, ask, tools })
  assert.equal(result.review, 'done')
  assert.equal(result.toolCalls, 2)
  assert.deepEqual(result.usage, { prompt_tokens: 30 })
  const second = requests[1].messages
  assert.deepEqual(second.slice(1), [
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
  assert.deepEqual(
    requests.map((r) => r.options.toolChoice),
    ['auto', 'auto']
  )
  // The caller's messages stay untouched.
  assert.equal(start.length, 1)
})

test('past the call budget the rest get an error, the model is told, and tools are switched off', async () => {
  const { ask, requests } = fakeAsk([
    reply('', [callOf('c1'), callOf('c2'), callOf('c3')]),
    reply('review')
  ])
  const result = await runReviewLoop({ messages: start, ask, tools, maxCalls: 2 })
  assert.equal(result.toolCalls, 2)
  const answers = requests[1].messages.filter((m) => m.role === 'tool')
  assert.match(answers[2].content, /^error: the tool budget is used up/)
  assert.match(answers[2].content, /Write the review now/)
  assert.equal(requests[1].options.toolChoice, 'none')
})

test('the round limit and the deadline also end the tool phase', async () => {
  const rounds = fakeAsk([reply('', [callOf('c1')]), reply('', [callOf('c2')]), reply('r')])
  await runReviewLoop({ messages: start, ask: rounds.ask, tools, maxRounds: 2 })
  assert.deepEqual(
    rounds.requests.map((r) => r.options.toolChoice),
    ['auto', 'auto', 'none']
  )

  let clock = 0
  const timed = fakeAsk([reply('', [callOf('c1')]), reply('r')])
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
  assert.deepEqual(
    timed.requests.map((r) => r.options.toolChoice),
    ['auto', 'none']
  )
  assert.match(timed.requests[1].messages.at(-1).content, /Write the review now/)
})

test('a model that still calls tools after the budget, or writes nothing, fails the run', async () => {
  const late = fakeAsk([reply('', [callOf('c1')]), reply('', [callOf('c2')])])
  await assert.rejects(
    runReviewLoop({ messages: start, ask: late.ask, tools, maxRounds: 1 }),
    /after the tool budget/
  )
  const empty = fakeAsk([reply('')])
  await assert.rejects(runReviewLoop({ messages: start, ask: empty.ask }), /no review text/)
})

test('a review written next to tool calls past the budget is used', async () => {
  const { ask } = fakeAsk([reply('', [callOf('c1')]), reply('the review', [callOf('c2')])])
  const result = await runReviewLoop({ messages: start, ask, tools, maxRounds: 1 })
  assert.equal(result.review, 'the review')
  assert.equal(result.toolCalls, 1)
})

test('the tool output cap ends the tool phase', async () => {
  const big = { run: () => 'x'.repeat(60) }
  const { ask, requests } = fakeAsk([
    reply('', [callOf('c1'), callOf('c2'), callOf('c3')]),
    reply('r')
  ])
  const result = await runReviewLoop({ messages: start, ask, tools: big, maxOutputChars: 100 })
  assert.equal(result.toolCalls, 2)
  const answers = requests[1].messages.filter((m) => m.role === 'tool')
  assert.match(answers[2].content, /^error: the tool budget is used up/)
  assert.equal(requests[1].options.toolChoice, 'none')
})

test('logged tool calls stay on one line', async () => {
  const lines = []
  const { ask } = fakeAsk([
    reply('', [
      { id: 'c1', name: 'read_file\n::error::x', arguments: '{"path":"a\\n::add-mask::y"}' }
    ]),
    reply('r')
  ])
  await runReviewLoop({ messages: start, ask, tools, log: (line) => lines.push(line) })
  assert.equal(lines.length, 1)
  assert.ok(!lines[0].includes('\n'))
})
