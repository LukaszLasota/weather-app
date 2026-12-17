import { test } from 'node:test'
import assert from 'node:assert/strict'
import { investigate, notesOf, reviewTwice, runReviewLoop, writeReview } from './review-loop.mjs'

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

const noSleep = async () => {}

/** fakeAsk whose scripted Error entries are thrown instead of returned. */
function throwingAsk(replies) {
  const fake = fakeAsk(replies)
  return {
    requests: fake.requests,
    ask: async (messages, options) => {
      const result = await fake.ask(messages, options)
      if (result instanceof Error) throw result
      return result
    }
  }
}

test('a dropped connection is retried once, in the investigation and in the final request', async () => {
  const lines = []
  const { ask, requests } = throwingAsk([
    new Error('terminated'),
    reply('', [callOf('c1')]),
    reply('notes'),
    new Error('HTTP 503: Service busy'),
    reply(REVIEW)
  ])
  const result = await runReviewLoop({
    messages: start,
    ask,
    tools,
    sleep: noSleep,
    log: (l) => lines.push(l)
  })
  assert.equal(result.review, REVIEW)
  assert.deepEqual(choices(requests), [
    'investigate:auto',
    'investigate:auto',
    'investigate:auto',
    'final:none',
    'final:none'
  ])
  assert.equal(lines.filter((l) => /trying again/.test(l)).length, 2)
})

test('a timeout is not retried, and a second transient failure is not either', async () => {
  const timeout = throwingAsk([new Error('The operation was aborted due to timeout')])
  await assert.rejects(runReviewLoop({ messages: start, ask: timeout.ask }), /timeout/)
  assert.equal(timeout.requests.length, 1)
  const twice = throwingAsk([new Error('terminated'), new Error('terminated')])
  await assert.rejects(
    runReviewLoop({ messages: start, ask: twice.ask, sleep: noSleep }),
    /terminated/
  )
  assert.equal(twice.requests.length, 2)
})

test("a budget at the first round leaves the caller's messages untouched", async () => {
  const message = { role: 'user', content: 'review' }
  const { ask } = fakeAsk([reply(REVIEW)])
  await runReviewLoop({ messages: [message], ask, tools, maxRounds: 0 })
  assert.equal(message.content, 'review')
})

test("the final review gets the second investigation's notes as leads", async () => {
  const first = await investigate({
    messages: start,
    ask: fakeAsk([reply('', [callOf('c1')]), reply('notes A')]).ask,
    tools
  })
  const { ask, requests } = fakeAsk([reply(REVIEW, [], { prompt_tokens: 7 })])
  const result = await writeReview(first, {
    ask,
    tools: true,
    secondNotes: 'B: null check missing at x.ts:3'
  })
  assert.equal(result.review, REVIEW)
  assert.equal(result.toolCalls, 1)
  const last = requests[0].messages.at(-1)
  assert.equal(last.role, 'user')
  assert.match(
    last.content,
    /<second-reviewer-notes>\nB: null check missing at x\.ts:3\n<\/second-reviewer-notes>/
  )
  assert.match(last.content, /Write the final review now/)
  assert.equal(requests[0].messages.at(-2).content, 'notes A')
})

test('notes are asked for when a budget ended the investigation', async () => {
  const done = await investigate({
    messages: start,
    ask: fakeAsk([reply('', [callOf('c1')])]).ask,
    tools,
    maxRounds: 1
  })
  assert.equal(done.ended, 'budget')
  const { ask, requests } = fakeAsk([reply('notes B', [], { prompt_tokens: 3 })])
  const { notes, rounds } = await notesOf(done, { ask })
  assert.equal(notes, 'notes B')
  assert.equal(rounds, 2)
  assert.deepEqual(choices(requests), ['investigate:none'])
  assert.match(requests[0].messages.at(-1).content, /Write your notes now/)

  const finished = { ...done, ended: 'notes', notes: 'kept' }
  assert.equal((await notesOf(finished, { ask: fakeAsk([]).ask })).notes, 'kept')
})

test('an investigation round is not retried past the tool deadline, and tools never run twice', async () => {
  let clock = 0
  let runs = 0
  const counting = { run: (name, args) => (runs++, `${name} ${args}`) }
  const { ask, requests } = throwingAsk([
    reply('', [callOf('c1')]),
    new Error('terminated'),
    reply(REVIEW)
  ])
  const result = await runReviewLoop({
    messages: start,
    ask: async (messages, options) => {
      clock += 100
      return ask(messages, options)
    },
    tools: counting,
    toolDeadline: 150,
    now: () => clock,
    sleep: noSleep
  })
  assert.equal(result.review, REVIEW)
  assert.equal(runs, 1)
  // The dropped round ended the investigation instead of a retry.
  assert.deepEqual(choices(requests), ['investigate:auto', 'investigate:auto', 'final:none'])
})

test('the notes request after a budget asks for notes without the review-now note', async () => {
  const done = await investigate({
    messages: start,
    ask: fakeAsk([reply('', [callOf('c1')])]).ask,
    tools,
    maxRounds: 1
  })
  const { ask, requests } = fakeAsk([reply('notes')])
  await notesOf(done, { ask })
  const sent = requests[0].messages
  assert.ok(!sent.some((m) => /Write the review now/.test(m.content ?? '')))
  // writeReview adds the note to the tool result for a single pass.
  const final = fakeAsk([reply(REVIEW)])
  await writeReview(done, { ask: final.ask, tools: true })
  assert.match(final.requests[0].messages.at(-1).content, /Write the review now/)
  assert.equal(final.requests[0].messages.at(-1).role, 'tool')
  assert.ok(!done.history.at(-1).content.includes('Write the review now'))
})

// A model for two parallel passes: replies by conversation, keyed by the
// first tool call id it was given, so the order of interleaving does not matter.
function twoPassAsk(script) {
  const requests = []
  const ask = async (messages, options) => {
    requests.push({ messages: structuredClone(messages), options })
    const firstCall = messages.find((m) => m.tool_calls)?.tool_calls[0].id
    const key = options.phase === 'final' ? 'final' : (firstCall ?? 'new')
    const queue = script[key]
    const next = typeof queue === 'function' ? queue(messages) : queue?.shift()
    if (next instanceof Error) throw next
    if (!next) throw new Error(`no reply for ${key}`)
    return next
  }
  return { ask, requests }
}

test("two passes: the second one's notes reach the final review and all costs are counted", async () => {
  const opening = [
    reply('', [callOf('a1'), callOf('a2')], { prompt_tokens: 1 }),
    reply('', [callOf('b1')], { prompt_tokens: 2 })
  ]
  const { ask, requests } = twoPassAsk({
    new: opening,
    a1: [reply('notes A', [], { prompt_tokens: 3 })],
    b1: [reply('notes B: x.ts:3 null', [], { prompt_tokens: 4 })],
    final: [reply(REVIEW, [], { prompt_tokens: 5 })]
  })
  const result = await reviewTwice({ messages: start, ask, tools, sleep: noSleep })
  assert.equal(result.review, REVIEW)
  assert.equal(result.passes, 2)
  assert.equal(result.note, null)
  assert.equal(result.toolCalls, 3)
  assert.equal(result.rounds, 5)
  assert.deepEqual(result.usage, { prompt_tokens: 15 })
  const final = requests.find((r) => r.options.phase === 'final').messages
  // The pass with more calls writes the review; the other gives its notes.
  assert.equal(final.at(-2).content, 'notes A')
  assert.match(final.at(-1).content, /<second-reviewer-notes>\nnotes B: x\.ts:3 null\n/)
})

test('two passes: the deeper pass writes the review even when the other finished with notes', async () => {
  const { ask, requests } = twoPassAsk({
    new: [reply('', [callOf('a1'), callOf('a2')]), reply('', [callOf('b1')])],
    // A runs out of rounds; B finishes with notes.
    a1: [reply('', [callOf('a3')])],
    b1: [reply('notes B')],
    final: [reply(REVIEW)]
  })
  const result = await reviewTwice({ messages: start, ask, tools, maxRounds: 2, sleep: noSleep })
  assert.equal(result.passes, 2)
  assert.equal(result.toolCalls, 4)
  // B's ready notes need no request; A's history carries the review-now note.
  assert.equal(
    requests.filter((r) => r.options.phase === 'investigate' && r.options.toolChoice === 'none')
      .length,
    0
  )
  const final = requests.find((r) => r.options.phase === 'final').messages
  assert.match(final.at(-1).content, /notes B/)
  assert.match(final.at(-2).content, /Write the review now/)
})

test('two passes: short of time, a pass with notes ready gives them, whatever its depth', async () => {
  const { ask, requests } = twoPassAsk({
    new: [reply('', [callOf('a1'), callOf('a2')]), reply('', [callOf('b1')])],
    // A finishes with notes, B (fewer calls) runs out of rounds.
    a1: [reply('notes A')],
    b1: [reply('', [callOf('b2')])],
    final: [reply(REVIEW)]
  })
  const result = await reviewTwice({
    messages: start,
    ask,
    tools,
    maxRounds: 2,
    now: () => 1000,
    runDeadline: 1500,
    notesNeedMs: 300,
    finalNeedsMs: 300,
    sleep: noSleep
  })
  assert.equal(result.note, null)
  assert.equal(
    requests.filter((r) => r.options.phase === 'investigate' && r.options.toolChoice === 'none')
      .length,
    0
  )
  const final = requests.find((r) => r.options.phase === 'final').messages
  assert.match(final.at(-1).content, /<second-reviewer-notes>\nnotes A\n/)
})

test('two passes: a dropped notes request is not retried when the final would lose its time', async () => {
  let clock = 0
  const { ask, requests } = twoPassAsk({
    new: [reply('', [callOf('a1'), callOf('a2')]), reply('', [callOf('b1')])],
    a1: [reply('', [callOf('a3')])],
    b1: [reply('', [callOf('b2')])],
    final: [reply(REVIEW)]
  })
  const result = await reviewTwice({
    messages: start,
    ask: async (messages, options) => {
      // The notes request drops after the clock passed the notes deadline.
      if (options.phase === 'investigate' && options.toolChoice === 'none') {
        clock = 1000
        requests.push({ messages, options })
        throw new Error('terminated')
      }
      return ask(messages, options)
    },
    tools,
    maxRounds: 2,
    now: () => clock,
    runDeadline: 1500,
    notesNeedMs: 300,
    finalNeedsMs: 300,
    sleep: noSleep
  })
  assert.equal(result.note, 'second notes failed')
  assert.equal(
    requests.filter((r) => r.options.phase === 'investigate' && r.options.toolChoice === 'none')
      .length,
    1
  )
})

test('two passes: no time for the notes request means one pass, its calls still counted', async () => {
  const lines = []
  const { ask, requests } = twoPassAsk({
    new: [reply('', [callOf('a1'), callOf('a2')]), reply('', [callOf('b1')])],
    a1: [reply('', [callOf('a3')])],
    b1: [reply('', [callOf('b2')])],
    final: [reply(REVIEW, [], { prompt_tokens: 1 })]
  })
  const result = await reviewTwice({
    messages: start,
    ask,
    tools,
    maxRounds: 2,
    now: () => 1000,
    runDeadline: 1500,
    notesNeedMs: 300,
    finalNeedsMs: 300,
    sleep: noSleep,
    log: (l) => lines.push(l)
  })
  assert.equal(result.note, 'second notes skipped, short of time')
  assert.equal(result.toolCalls, 5)
  assert.ok(
    !requests.some((r) => r.options.phase === 'investigate' && r.options.toolChoice === 'none')
  )
  assert.ok(!requests.at(-1).messages.at(-1).content.includes('second-reviewer-notes'))
  assert.match(lines.at(-1), /Too little time left/)
})

test('two passes: a failed pass or failed notes fall back to one pass; both failing throws', async () => {
  const oneFails = twoPassAsk({
    new: [reply('', [callOf('a1')]), new Error('HTTP 400: bad request')],
    a1: [reply('notes A')],
    final: [reply(REVIEW)]
  })
  const single = await reviewTwice({ messages: start, ask: oneFails.ask, tools, sleep: noSleep })
  assert.equal(single.passes, 1)
  assert.equal(single.note, 'second pass failed')

  const notesFail = twoPassAsk({
    new: [reply('', [callOf('a1'), callOf('a2')]), reply('', [callOf('b1')])],
    a1: [reply('', [callOf('a3')])],
    b1: [reply('', [callOf('b2')]), new Error('HTTP 400: bad request')],
    final: [reply(REVIEW)]
  })
  const noNotes = await reviewTwice({
    messages: start,
    ask: notesFail.ask,
    tools,
    maxRounds: 2,
    sleep: noSleep
  })
  assert.equal(noNotes.note, 'second notes failed')
  assert.equal(noNotes.toolCalls, 5)

  const bothFail = twoPassAsk({ new: [new Error('HTTP 400: a'), new Error('HTTP 400: b')] })
  await assert.rejects(
    reviewTwice({ messages: start, ask: bothFail.ask, tools, sleep: noSleep }),
    /HTTP 400/
  )
})

test('a retry is dropped when the wait before it passes the deadline', async () => {
  let clock = 0
  const { ask, requests } = throwingAsk([
    reply('', [callOf('c1')]),
    new Error('terminated'),
    reply(REVIEW)
  ])
  const result = await runReviewLoop({
    messages: start,
    ask,
    tools,
    toolDeadline: 100,
    now: () => clock,
    // The failure comes before the deadline, the end of the wait after it.
    sleep: async () => {
      clock = 200
    }
  })
  assert.equal(result.review, REVIEW)
  assert.deepEqual(choices(requests), ['investigate:auto', 'investigate:auto', 'final:none'])
})
