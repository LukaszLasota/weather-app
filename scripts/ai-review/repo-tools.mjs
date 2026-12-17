// Read-only tools the reviewer model may call to look at the repository at
// the pull request head: read a file, search the code, list a folder. They
// only read git objects (never the work tree, so a symlink stays its link
// text), never run anything from the pull request, and never return files
// that may hold secrets.

import { execFileSync } from 'node:child_process'
import { isSecretPath, numberLines } from './lib.mjs'

const OID = /^[0-9a-f]{40}$/

const count = (n, one, many) => `${n} ${n === 1 ? one : many}`

export const TOOL_DEFINITIONS = [
  {
    type: 'function',
    function: {
      name: 'read_file',
      description:
        'Read a file of the repository at the pull request head, with line numbers. Use it to check callers, callees, tests, migrations and configuration before you report a finding about them.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Path from the repository root.' },
          start_line: { type: 'integer', minimum: 1, description: 'First line (default 1).' },
          end_line: { type: 'integer', minimum: 1, description: 'Last line (default: the end).' }
        },
        required: ['path'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'search_code',
      description:
        'Search the text of all files at the pull request head (git grep). Returns "path:line: text" for each matching line. Use it to find where a changed function, type, setting or table is used.',
      parameters: {
        type: 'object',
        properties: {
          pattern: { type: 'string', description: 'Text to find.' },
          regex: {
            type: 'boolean',
            description:
              'Treat the pattern as an extended regular expression (default: plain text).'
          },
          ignore_case: { type: 'boolean', description: 'Ignore letter case (default false).' },
          path: {
            type: 'string',
            description: 'Only search this folder or file, from the repository root.'
          }
        },
        required: ['pattern'],
        additionalProperties: false
      }
    }
  },
  {
    type: 'function',
    function: {
      name: 'list_files',
      description: 'List the files under a folder at the pull request head, recursively.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Folder from the repository root; "" for all.' }
        },
        required: ['path'],
        additionalProperties: false
      }
    }
  }
]

/**
 * A repository path the model asked for, or an error message. Paths are
 * relative to the root; "..", absolute paths and control characters are refused.
 */
export function cleanPath(value, { allowRoot = false } = {}) {
  if (typeof value !== 'string') return { error: 'path must be a string' }
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f]/.test(value)) return { error: 'path contains control characters' }
  const path = value
    .trim()
    .replace(/^\.\/+/, '')
    .replace(/\/+$/, '')
  if (!path) return allowRoot ? { path: '' } : { error: 'path is empty' }
  if (path.startsWith('/'))
    return { error: 'use a path from the repository root, not an absolute one' }
  if (path.split('/').some((part) => part === '..' || part === '.' || part === ''))
    return { error: 'path must not contain "..", "." or empty parts' }
  return { path }
}

/**
 * Tools bound to one commit. run(name, argsJson) always returns text for the
 * model: results, or "error: ..." it can act on. Output is capped per call.
 * @param {{ oid: string, cwd?: string, maxChars?: number, maxMatches?: number,
 *   timeoutMs?: number }} options
 */
export function createRepoTools({
  oid,
  cwd = process.cwd(),
  maxChars = 40_000,
  maxMatches = 200,
  timeoutMs = 15_000
}) {
  if (!OID.test(oid)) throw new Error('invalid commit id')

  const git = (args, { okCodes = [0] } = {}) => {
    try {
      return execFileSync('git', args, {
        cwd,
        encoding: 'utf8',
        maxBuffer: 32 * 1024 * 1024,
        timeout: timeoutMs,
        // No pager, no prompts, no lazy fetch surprises from the environment.
        // GIT_NO_LAZY_FETCH: a file missing from the partial clone is an
        // error, not a network request (the head was fetched up front).
        env: {
          ...process.env,
          GIT_PAGER: 'cat',
          GIT_TERMINAL_PROMPT: '0',
          GIT_NO_LAZY_FETCH: '1'
        },
        stdio: ['ignore', 'pipe', 'pipe']
      })
    } catch (error) {
      if (okCodes.includes(error.status)) return String(error.stdout ?? '')
      throw error
    }
  }

  const cap = (text, note) =>
    text.length > maxChars
      ? `${text.slice(0, maxChars)}\n[cut at ${maxChars} characters: ${note}]`
      : text

  const objectType = (path) => {
    try {
      return git(['cat-file', '-t', `${oid}:${path}`]).trim()
    } catch {
      return null
    }
  }

  function readFile({ path: raw, start_line: start, end_line: end }) {
    const { path, error } = cleanPath(raw)
    if (error) return `error: ${error}`
    if (isSecretPath(path)) return 'error: this file may hold secrets and is not shared'
    const type = objectType(path)
    if (type === 'tree') return `error: ${path} is a folder; use list_files`
    if (type !== 'blob') return `error: ${path} does not exist at the pull request head`
    const text = git(['cat-file', 'blob', `${oid}:${path}`])
    if (text.includes('\u0000')) return `error: ${path} is a binary file`
    const lines = text.split('\n')
    if (lines.at(-1) === '') lines.pop()
    const first = Number.isInteger(start) && start > 0 ? start : 1
    const last = Number.isInteger(end) && end >= first ? Math.min(end, lines.length) : lines.length
    if (first > lines.length) return `error: ${path} has only ${lines.length} lines`
    const body = numberLines(lines.slice(first - 1, last).join('\n'), first)
    return cap(
      `${path} (lines ${first}-${last} of ${lines.length})\n${body}`,
      'ask again with start_line to read further'
    )
  }

  function searchCode({ pattern, regex = false, ignore_case: ignoreCase = false, path: raw }) {
    if (typeof pattern !== 'string' || !pattern) return 'error: pattern must be a non-empty string'
    if (pattern.length > 500) return 'error: pattern is longer than 500 characters'
    const scope = raw === undefined ? { path: '' } : cleanPath(raw, { allowRoot: true })
    if (scope.error) return `error: ${scope.error}`
    const args = ['grep', '-n', '-z', '-I', '--no-color', regex ? '-E' : '-F']
    if (ignoreCase) args.push('-i')
    args.push('-e', pattern, oid)
    if (scope.path) args.push('--', `:(literal)${scope.path}`)
    let out
    try {
      out = git(args, { okCodes: [1] })
    } catch (error) {
      if (error.code === 'ETIMEDOUT') return 'error: the search took too long; narrow it with path'
      if (error.code === 'ENOBUFS') return 'error: too many matches; narrow the search'
      const reason = String(error.stderr ?? '')
        .trim()
        .split('\n')
        .pop()
      return `error: search failed${reason ? ` (${reason})` : ''}`
    }
    const prefix = `${oid}:`
    const matches = []
    let total = 0
    for (const line of out.split('\n')) {
      if (!line) continue
      const [file, number, ...text] = line.split('\u0000')
      const path = file.startsWith(prefix) ? file.slice(prefix.length) : file
      if (isSecretPath(path)) continue
      total += 1
      if (matches.length < maxMatches) matches.push(`${path}:${number}: ${text.join('\u0000')}`)
    }
    if (!total) return 'no matches'
    const more =
      total > matches.length
        ? `\n[${total - matches.length} more matches not shown; narrow the search]`
        : ''
    return cap(
      `${count(total, 'match', 'matches')}\n${matches.join('\n')}${more}`,
      'narrow the search'
    )
  }

  function listFiles({ path: raw }) {
    const { path, error } = cleanPath(raw ?? '', { allowRoot: true })
    if (error) return `error: ${error}`
    const args = ['ls-tree', '-r', '--name-only', '-z', oid]
    if (path) args.push('--', `:(literal)${path}`)
    const files = git(args).split('\u0000').filter(Boolean)
    if (!files.length) return `error: nothing at ${path || 'the root'}`
    return cap(
      `${count(files.length, 'file', 'files')}\n${files.join('\n')}`,
      'list a narrower folder'
    )
  }

  const handlers = { read_file: readFile, search_code: searchCode, list_files: listFiles }

  return {
    run(name, argsJson) {
      // Own keys only: "constructor" or "toString" must not pass as tools.
      const handler = Object.hasOwn(handlers, name) ? handlers[name] : null
      if (!handler) return `error: unknown tool ${String(name).slice(0, 50)}`
      let args
      try {
        args = argsJson ? JSON.parse(argsJson) : {}
      } catch {
        return 'error: arguments are not valid JSON'
      }
      if (!args || typeof args !== 'object' || Array.isArray(args))
        return 'error: arguments must be a JSON object'
      try {
        return handler(args)
      } catch (error) {
        return `error: the tool failed (${error.code ?? error.status ?? 'unknown'})`
      }
    }
  }
}
