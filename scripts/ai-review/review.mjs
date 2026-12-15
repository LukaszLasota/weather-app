// Advisory DeepSeek review of a pull request: posts one PR comment and
// updates it on every push. Never fails the build because of DeepSeek.
//
// Usage: node scripts/ai-review/review.mjs <pr-number> [--dry-run]
// Env:   DEEPSEEK_API_KEY (required for a real review), DEEPSEEK_MODEL
//        (default deepseek-flash), DEEPSEEK_BASE_URL (default
//        https://api.deepseek.com), GITHUB_REPOSITORY (owner/name), GH_TOKEN.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildMessages,
  filterDiff,
  findReviewComment,
  formatComment,
  formatSkipComment,
  parseCompletion,
} from './lib.mjs';

const REQUEST_TIMEOUT_MS = 5 * 60 * 1000;

function gh(args, input) {
  return execFileSync('gh', args, {
    encoding: 'utf8',
    input,
    maxBuffer: 64 * 1024 * 1024,
    stdio: ['pipe', 'pipe', 'inherit'],
  });
}

function exitWith(message, code) {
  console.error(message);
  process.exit(code);
}

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const prNumber = args.find((arg) => /^\d+$/.test(arg));
if (!prNumber) exitWith('Usage: node scripts/ai-review/review.mjs <pr-number> [--dry-run]', 2);

const repo = process.env.GITHUB_REPOSITORY || gh(['repo', 'view', '--json', 'nameWithOwner', '-q', '.nameWithOwner']).trim();
if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) exitWith(`Invalid repository name: ${repo}`, 2);

const model = process.env.DEEPSEEK_MODEL || 'deepseek-flash';
if (!/^[\w.-]+$/.test(model)) exitWith(`Invalid model name: ${model}`, 2);

const baseUrl = (process.env.DEEPSEEK_BASE_URL || 'https://api.deepseek.com').replace(/\/+$/, '');
const apiKey = process.env.DEEPSEEK_API_KEY;

async function askDeepSeek(messages) {
  const response = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({ model, messages, stream: false }),
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
  });
  const raw = await response.text();
  if (!response.ok) {
    let detail = '';
    try {
      detail = JSON.parse(raw.trim()).error?.message ?? '';
    } catch {
      // Body is not JSON; the status code is enough.
    }
    throw new Error(`HTTP ${response.status}${detail ? `: ${detail}` : ''}`);
  }
  return parseCompletion(raw);
}

function publish(body) {
  if (dryRun) {
    console.log(body);
    return;
  }
  const comments = JSON.parse(gh(['api', `repos/${repo}/issues/${prNumber}/comments?per_page=100`]));
  const commentId = findReviewComment(comments);
  const payload = JSON.stringify({ body });
  if (commentId) {
    gh(['api', '-X', 'PATCH', `repos/${repo}/issues/comments/${commentId}`, '--input', '-'], payload);
    console.log(`Updated review comment ${commentId}.`);
  } else {
    gh(['api', '-X', 'POST', `repos/${repo}/issues/${prNumber}/comments`, '--input', '-'], payload);
    console.log('Posted review comment.');
  }
}

const pr = JSON.parse(gh(['pr', 'view', prNumber, '--repo', repo, '--json', 'title,body,headRefOid']));
const commit = pr.headRefOid;

if (!apiKey) {
  publish(formatSkipComment({ reason: 'the `DEEPSEEK_API_KEY` secret is not available to this run.', commit }));
  process.exit(0);
}

let rawDiff;
try {
  rawDiff = gh(['pr', 'diff', prNumber, '--repo', repo]);
} catch {
  // GitHub refuses diffs over 20,000 lines or 300 files.
  publish(formatSkipComment({ reason: 'GitHub did not return the diff (it may be too large).', commit }));
  process.exit(0);
}

const { text, skipped, truncated } = filterDiff(rawDiff);
if (!text.trim()) {
  publish(formatSkipComment({ reason: 'no reviewable changes (only generated or lock files).', commit }));
  process.exit(0);
}

const instructions = readFileSync(join(dirname(fileURLToPath(import.meta.url)), 'prompt.md'), 'utf8');
const rulesPath = join(process.cwd(), '.claude', 'CLAUDE.md');
const projectRules = existsSync(rulesPath) ? readFileSync(rulesPath, 'utf8') : '';
const messages = buildMessages({ instructions, projectRules, title: pr.title, body: pr.body, diff: text, skipped, truncated });

let review;
try {
  review = await askDeepSeek(messages);
} catch (error) {
  console.error(`DeepSeek review failed: ${error.message}`);
  publish(formatSkipComment({ reason: `the DeepSeek request failed (${error.message}).`, commit }));
  process.exit(0);
}

publish(formatComment({ review, model, commit, skipped, truncated }));
