// Advisory DeepSeek review of a pull request: posts a new PR comment on
// every run. Never fails the build because of DeepSeek.
//
// The model may read more of the repository at the pull request head through
// read-only tools (repo-tools.mjs) for a limited number of rounds. With
// two passes it runs two independent investigations in parallel and writes
// one review from both: a second look finds what one misses. The workflow
// asks for one pass by default, to keep the API cost down.
//
// Usage: node scripts/ai-review/review.mjs <pr-number> [--dry-run]
// Env:   DEEPSEEK_API_KEY (required for a real review), DEEPSEEK_MODEL
//        (default deepseek-flash), DEEPSEEK_REASONING_EFFORT (low, high or max;
//        unset keeps the API default), DEEPSEEK_BASE_URL (default
//        https://api.deepseek.com), GITHUB_REPOSITORY (owner/name), GH_TOKEN,
//        AI_REVIEW_PASSES (auto, 1 or 2; auto is 2 for the first review of a
//        pull request, 1 after that).

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { fetchPullHead, gitAuthEnv, localDiff, prefetchTree } from './git-diff.mjs'
import {
  buildMessages,
  fileContext,
  filterDiff,
  formatComment,
  formatSkipComment,
  isUsableApiKey,
  latestPlanPath,
  numberDiff,
  parseStream,
  redactSecrets,
  runFacts,
  selectDiscussion,
  vendoredSkillPrefixes
} from './lib.mjs'
import { createRepoTools, TOOL_DEFINITIONS } from './repo-tools.mjs'
import { reviewTwice, runReviewLoop } from './review-loop.mjs'

// One request on a large pull request with max reasoning effort can take
// several minutes. An investigation round (high effort) gets a shorter
// timeout than the final review, no tool round (and no retry of one) starts
// after TOOL_PHASE_MS, and every request must finish by RUN_DEADLINE_MS: a
// tool round started just before minute 12 ends by minute 18 (plus
// synchronous tool calls), which leaves the final review about its full 12
// minutes before minute 31, below the job's 35. With two passes, the second
// pass's notes request (up to 6 minutes) runs only if the final still gets
// its 12 minutes after it.
const REQUEST_TIMEOUT_MS = 12 * 60 * 1000
const TOOL_REQUEST_TIMEOUT_MS = 6 * 60 * 1000
const TOOL_PHASE_MS = 12 * 60 * 1000
const RUN_DEADLINE_MS = 31 * 60 * 1000
const MAX_TOOL_ROUNDS = 10
const MAX_TOOL_CALLS = 40
// The API default is 64K with thinking and 128K with max effort; set it
// explicitly so a review cut at the limit is a clear, known case.
const MAX_OUTPUT_TOKENS = 128 * 1024
const MAX_PLAN_CHARS = 80_000
const startedAt = Date.now()

function gh(args, input) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'inherit']
  })
}

function exitWith(message, code) {
  console.error(message)
  process.exit(code)
}

const args = process.argv.slice(2)
const dryRun = args.includes('--dry-run')
const prNumber = args.find((arg) => /^\d+$/.test(arg))
if (!prNumber) exitWith('Usage: node scripts/ai-review/review.mjs <pr-number> [--dry-run]', 2)

const repo =
  process.env.GITHUB_REPOSITORY ||
  gh(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']).trim()
if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) exitWith(`Invalid repository name: ${repo}`, 2)

const model = process.env.DEEPSEEK_MODEL || 'deepseek-flash'
if (!/^[\w.-]+$/.test(model)) exitWith(`Invalid model name: ${model}`, 2)
const reasoningEffort = process.env.DEEPSEEK_REASONING_EFFORT?.trim() || ''
if (reasoningEffort && !/^(low|high|max)$/.test(reasoningEffort))
  exitWith(`Invalid reasoning effort: ${reasoningEffort} (use low, high or max)`, 2)
const passesSetting = process.env.AI_REVIEW_PASSES?.trim() || 'auto'
if (!/^(auto|1|2)$/.test(passesSetting))
  exitWith(`Invalid AI_REVIEW_PASSES: ${passesSetting} (use auto, 1 or 2)`, 2)

const baseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '')
// A trailing newline from pasting the secret is harmless; trim it before validating.
const apiKey = process.env.DEEPSEEK_API_KEY?.trim()
// Error text can quote request headers or git settings: never publish these values.
const redact = (text) =>
  redactSecrets(text, [apiKey, process.env.GH_TOKEN, process.env.GITHUB_TOKEN])

// Tool rounds at max effort took over six minutes each on a small pull
// request, so the investigation runs at high and only the final review at max.
const effortFor = (phase) =>
  phase === 'investigate' && reasoningEffort === 'max' ? 'high' : reasoningEffort

async function askDeepSeek(messages, { toolChoice, phase }) {
  const effort = effortFor(phase)
  const left = startedAt + RUN_DEADLINE_MS - Date.now()
  if (left < 60_000) throw new Error('the review ran out of time')
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages,
      stream: true,
      stream_options: { include_usage: true },
      max_tokens: MAX_OUTPUT_TOKENS,
      ...(effort && { reasoning_effort: effort }),
      ...(toolChoice && { tools: TOOL_DEFINITIONS, tool_choice: toolChoice })
    }),
    signal: AbortSignal.timeout(
      Math.min(phase === 'investigate' ? TOOL_REQUEST_TIMEOUT_MS : REQUEST_TIMEOUT_MS, left)
    )
  })
  const raw = await response.text()
  if (!response.ok) {
    let detail = ''
    try {
      detail = JSON.parse(raw.trim()).error?.message ?? ''
    } catch {
      // Body is not JSON; the status code is enough.
    }
    throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ''}`)
  }
  return parseStream(raw)
}

function publish(body) {
  if (dryRun) {
    console.log(body)
    return
  }
  // A new comment per run, never an edit: earlier reviews and the replies to
  // them stay readable in the conversation.
  const payload = JSON.stringify({ body })
  gh(['api', '-X', 'POST', `repos/${repo}/issues/${prNumber}/comments`, '--input', '-'], payload)
  console.log('Posted review comment.')
}

// REST rather than `gh pr view --json`, whose fields differ between gh versions.
const prData = JSON.parse(gh(['api', `repos/${repo}/pulls/${prNumber}`]))
const pr = { title: prData.title, body: prData.body ?? '', baseOid: prData.base.sha }
const commit = prData.head.sha

if (!apiKey) {
  publish(
    formatSkipComment({
      reason: 'the `DEEPSEEK_API_KEY` secret is not available to this run.',
      commit
    })
  )
  process.exit(0)
}
if (!isUsableApiKey(apiKey)) {
  publish(
    formatSkipComment({
      reason:
        'the `DEEPSEEK_API_KEY` secret contains a space, a line break or another character an HTTP header cannot carry. Save the secret again as a single line.',
      commit
    })
  )
  process.exit(0)
}

let rawDiff
try {
  rawDiff = gh(['pr', 'diff', prNumber, '--repo', repo])
} catch {
  // GitHub refuses diffs over 20,000 lines or 300 files: compute it with git.
  console.error('GitHub did not return the diff; computing it locally with git.')
  try {
    rawDiff = localDiff({
      baseOid: pr.baseOid,
      headOid: commit,
      prNumber,
      env: gitAuthEnv(process.env.GH_TOKEN)
    })
  } catch (error) {
    publish(
      formatSkipComment({
        reason: `the diff could not be read from GitHub or computed with git (${redact(error.message)}).`,
        commit
      })
    )
    process.exit(0)
  }
}

const thirdPartyPath = join(process.cwd(), '.claude', 'skills', 'THIRD_PARTY.md')
const skipPrefixes = existsSync(thirdPartyPath)
  ? vendoredSkillPrefixes(readFileSync(thirdPartyPath, 'utf8'))
  : []
if (existsSync(thirdPartyPath) && skipPrefixes.length === 0) {
  console.error(
    'Warning: .claude/skills/THIRD_PARTY.md lists no skills in its table; third-party skills stay in the diff.'
  )
}
console.error(`Leaving out ${skipPrefixes.length} third-party skill folders.`)
const { text, skipped, truncated, kept } = filterDiff(rawDiff, { skipPrefixes })
if (!text.trim()) {
  publish(
    formatSkipComment({
      reason: 'no reviewable changes (only generated, lock or third-party files).',
      commit
    })
  )
  process.exit(0)
}

// Context beyond the diff: the full changed files, the repository's file list
// and the earlier discussion. Each part is optional; a failure only means the
// model sees less, and the review still runs.
function tryOrWarn(what, fn, fallback) {
  try {
    return fn()
  } catch (error) {
    console.error(`Could not read ${what}: ${redact(error.message)}`)
    return fallback
  }
}

const treeData = tryOrWarn(
  'the repository tree',
  () => JSON.parse(gh(['api', `repos/${repo}/git/trees/${commit}?recursive=1`])),
  null
)
const { files, omittedFiles, paths, pathsComplete } = fileContext({
  treeData,
  kept,
  shownDiff: text,
  skipPrefixes,
  fetchBlob: (sha, path) =>
    tryOrWarn(
      path,
      () =>
        gh([
          'api',
          '-H',
          'Accept: application/vnd.github.raw+json',
          `repos/${repo}/git/blobs/${sha}`
        ]),
      null
    )
})

function readComments() {
  const all = []
  for (let page = 1; page <= 20; page++) {
    const batch = JSON.parse(
      gh(['api', `repos/${repo}/issues/${prNumber}/comments?per_page=100&page=${page}`])
    )
    all.push(...batch)
    if (batch.length < 100) break
  }
  return all
}
const comments = tryOrWarn('the earlier comments', readComments, null)
const discussion = selectDiscussion(comments ?? [])

// The newest stage plan, unless the pull request changes it (then it is
// already among the full files).
const planPath = latestPlanPath(paths)
const planEntry = treeData?.tree?.find((entry) => entry.path === planPath && entry.type === 'blob')
let plan = null
if (planPath && planEntry && !files.some((file) => file.path === planPath)) {
  const text = tryOrWarn(
    planPath,
    () =>
      gh([
        'api',
        '-H',
        'Accept: application/vnd.github.raw+json',
        `repos/${repo}/git/blobs/${planEntry.sha}`
      ]),
    null
  )
  if (typeof text === 'string')
    plan = {
      path: planPath,
      text:
        text.length > MAX_PLAN_CHARS
          ? `${text.slice(0, MAX_PLAN_CHARS)}\n[plan cut at ${MAX_PLAN_CHARS} characters]`
          : text
    }
}

// The tools read git objects of the pull request head. The CI checkout is a
// partial clone of the base branch, so fetch the head and its files first.
const repoTools = tryOrWarn(
  'the pull request head for the tools',
  () => {
    const env = gitAuthEnv(process.env.GH_TOKEN)
    fetchPullHead({ baseOid: pr.baseOid, headOid: commit, prNumber, env })
    console.error(`Fetched ${prefetchTree({ oid: commit, env })} files for the tools.`)
    return createRepoTools({ oid: commit })
  },
  null
)
console.error(
  `Context: ${files.length} full files, ${omittedFiles.length} omitted, ${paths.length} paths` +
    `${pathsComplete ? '' : ' (incomplete)'}, ${discussion.entries.length} discussion entries, ` +
    `plan ${plan ? plan.path : 'none'}, tools ${repoTools ? 'on' : 'off'}.`
)

const instructions = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'prompt.md'),
  'utf8'
)
const rulesPath = join(process.cwd(), '.claude', 'CLAUDE.md')
const projectRules = existsSync(rulesPath) ? readFileSync(rulesPath, 'utf8') : ''
const messageInput = {
  instructions,
  projectRules,
  title: pr.title,
  body: pr.body,
  diff: numberDiff(text),
  skipped,
  truncated,
  files,
  omittedFiles,
  paths,
  pathsComplete,
  discussion,
  plan,
  tools: Boolean(repoTools)
}
const messages = buildMessages(messageInput)

// Unknown (the comments could not be read) counts as reviewed: one pass.
const firstReview = comments !== null && !discussion.reviewed
const passes = passesSetting === 'auto' ? (firstReview ? 2 : 1) : Number(passesSetting)
const logLine = (line) => console.error(redact(line))
const loopOptions = (input) => ({
  messages: input.messages,
  ask: askDeepSeek,
  tools: input.tools,
  maxRounds: MAX_TOOL_ROUNDS,
  maxCalls: MAX_TOOL_CALLS,
  toolDeadline: startedAt + TOOL_PHASE_MS,
  log: logLine
})

const review = async (input) =>
  passes === 2 && input.tools
    ? reviewTwice({
        ...loopOptions(input),
        runDeadline: startedAt + RUN_DEADLINE_MS,
        notesNeedMs: TOOL_REQUEST_TIMEOUT_MS,
        finalNeedsMs: REQUEST_TIMEOUT_MS
      })
    : { ...(await runReviewLoop(loopOptions(input))), passes: 1, note: null }

let result
let toolsFailed = false
try {
  try {
    result = await review({ messages, tools: repoTools })
  } catch (error) {
    if (!repoTools) throw error
    // Whatever went wrong with tools (an API that rejects them, a context
    // that grew too large, a slow tool round), try once more without them.
    console.error(`Review with tools failed (${redact(error.message)}); retrying without tools.`)
    toolsFailed = true
    result = await review({
      messages: buildMessages({ ...messageInput, tools: false }),
      tools: null
    })
  }
} catch (error) {
  const reason = redact(error.message)
  console.error(`DeepSeek review failed: ${reason}`)
  publish(formatSkipComment({ reason: `the DeepSeek request failed (${reason}).`, commit }))
  process.exit(0)
}

const extraFacts = runFacts({ toolCalls: result.toolCalls, usage: result.usage })
// The tokens of the failed attempt are not counted here; the job log has the error.
if (toolsFailed) extraFacts.unshift('tools failed, reviewed without them')
if (result.passes === 2)
  extraFacts.unshift(`2 independent passes${result.note ? ` (${result.note})` : ''}`)
else if (result.note) extraFacts.unshift(result.note)
console.error(
  `Review done in ${result.rounds} requests: ${extraFacts.join(', ') || 'no usage data'}.`
)
publish(formatComment({ review: result.review, model, commit, skipped, truncated, extraFacts }))
