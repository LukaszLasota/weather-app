// Advisory DeepSeek review of a pull request: posts a new PR comment on
// every run. Never fails the build because of DeepSeek.
//
// Usage: node scripts/ai-review/review.mjs <pr-number> [--dry-run]
// Env:   DEEPSEEK_API_KEY (required for a real review), DEEPSEEK_MODEL
//        (default deepseek-flash), DEEPSEEK_REASONING_EFFORT (low, high or max;
//        unset keeps the API default), DEEPSEEK_BASE_URL (default
//        https://api.deepseek.com), GITHUB_REPOSITORY (owner/name), GH_TOKEN.

import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { gitAuthEnv, localDiff } from './git-diff.mjs'
import {
  buildMessages,
  filesToSend,
  filterDiff,
  formatComment,
  formatSkipComment,
  isUsableApiKey,
  parseCompletion,
  planFiles,
  redactSecrets,
  repoPaths,
  selectDiscussion,
  vendoredSkillPrefixes
} from './lib.mjs'

// A large pull request with full files and high reasoning effort can take
// several minutes; the job itself allows 20.
const REQUEST_TIMEOUT_MS = 12 * 60 * 1000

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

const baseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '')
// A trailing newline from pasting the secret is harmless; trim it before validating.
const apiKey = process.env.DEEPSEEK_API_KEY?.trim()
// Error text can quote request headers or git settings: never publish these values.
const redact = (text) =>
  redactSecrets(text, [apiKey, process.env.GH_TOKEN, process.env.GITHUB_TOKEN])

async function askDeepSeek(messages) {
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages,
      stream: false,
      ...(reasoningEffort && { reasoning_effort: reasoningEffort })
    }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS)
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
  return parseCompletion(raw)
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
const files = []
const omittedFiles = []
let paths = []
let pathsComplete = true
// Without the tree nothing is known about the files: send only the diff,
// rather than claim that changed files are missing.
if (treeData) {
  const blobs = new Map(
    (treeData.tree ?? []).filter((e) => e.type === 'blob').map((e) => [e.path, e])
  )
  const plan = planFiles(
    filesToSend(kept, text).map((path) => ({
      path,
      size: blobs.get(path)?.size,
      sha: blobs.get(path)?.sha
    }))
  )
  omittedFiles.push(...plan.omitted)
  for (const { path, sha } of plan.included) {
    // The blob by its id: exactly the size the plan counted, and a symlink
    // stays the link text instead of the file it points to.
    const content = /^[0-9a-f]{40}$/.test(sha)
      ? tryOrWarn(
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
      : null
    if (content === null) omittedFiles.push({ path, reason: 'could not be read' })
    else if (content.includes('\u0000')) omittedFiles.push({ path, reason: 'binary' })
    else files.push({ path, text: content })
  }
  ;({ paths, complete: pathsComplete } = repoPaths(treeData.tree ?? [], {
    skipPrefixes,
    treeTruncated: Boolean(treeData.truncated)
  }))
}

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
const discussion = selectDiscussion(tryOrWarn('the earlier comments', readComments, []))
console.error(
  `Context: ${files.length} full files, ${omittedFiles.length} omitted, ${paths.length} paths` +
    `${pathsComplete ? '' : ' (incomplete)'}, ${discussion.entries.length} discussion entries.`
)

const instructions = readFileSync(
  join(dirname(fileURLToPath(import.meta.url)), 'prompt.md'),
  'utf8'
)
const rulesPath = join(process.cwd(), '.claude', 'CLAUDE.md')
const projectRules = existsSync(rulesPath) ? readFileSync(rulesPath, 'utf8') : ''
const messages = buildMessages({
  instructions,
  projectRules,
  title: pr.title,
  body: pr.body,
  diff: text,
  skipped,
  truncated,
  files,
  omittedFiles,
  paths,
  pathsComplete,
  discussion
})

let review
try {
  review = await askDeepSeek(messages)
} catch (error) {
  const reason = redact(error.message)
  console.error(`DeepSeek review failed: ${reason}`)
  publish(formatSkipComment({ reason: `the DeepSeek request failed (${reason}).`, commit }))
  process.exit(0)
}

publish(formatComment({ review, model, commit, skipped, truncated }))
