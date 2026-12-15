import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { checkWorkspace, missingScripts, workspaceDirs } from './check-workspace-scripts.mjs'

const WORKSPACE_YAML = 'packages:\n  - apps/*\n  - packages/*\n\ninjectWorkspacePackages: true\n'

function tempWorkspace(files) {
  const root = mkdtempSync(join(tmpdir(), 'ws-scripts-'))
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, '..'), { recursive: true })
    writeFileSync(join(root, path), content)
  }
  return root
}

const pkg = (name, scripts) => JSON.stringify({ name, scripts })
const ALL = { 'type-check': 'tsc', test: 'vitest run', build: 'tsc' }

test('workspaceDirs reads the folders from the packages list of pnpm-workspace.yaml', () => {
  assert.deepEqual(workspaceDirs(WORKSPACE_YAML), ['apps', 'packages'])
  assert.deepEqual(workspaceDirs('packages:\n  - \'tools/*\'\n  - "apps/*"\n'), ['tools', 'apps'])
})

test('workspaceDirs matches the real pnpm-workspace.yaml', () => {
  const yaml = readFileSync(new URL('../../pnpm-workspace.yaml', import.meta.url), 'utf8')
  assert.deepEqual(workspaceDirs(yaml), ['apps', 'packages'])
})

test('workspaceDirs ignores YAML comments inside and around the packages list', () => {
  const yaml =
    'packages:\n  # front end and API\n  - apps/*\n  # shared code\n  - packages/* # types\n'
  assert.deepEqual(workspaceDirs(yaml), ['apps', 'packages'])
})

test('workspaceDirs reads entries after a blank line inside the packages list', () => {
  const yaml = 'packages:\n  - apps/*\n\n  - tools/*\n\ninjectWorkspacePackages: true\n'
  assert.deepEqual(workspaceDirs(yaml), ['apps', 'tools'])
})

test('workspaceDirs rejects patterns it cannot check and a missing list', () => {
  assert.throws(
    () => workspaceDirs('packages:\n  - apps/**\n'),
    /unsupported workspace pattern "apps\/\*\*"/
  )
  assert.throws(() => workspaceDirs('packages:\n  - libs/core\n'), /unsupported workspace pattern/)
  assert.throws(() => workspaceDirs('injectWorkspacePackages: true\n'), /no packages list/)
})

test('missingScripts lists each package and script that is absent', () => {
  const packages = [
    { name: '@weatherhub/shared', scripts: ALL },
    {
      name: '@weatherhub/web',
      scripts: { 'type-check': 'nuxt typecheck', build: 'nuxt generate' }
    },
    { name: '@weatherhub/api' }
  ]
  assert.deepEqual(missingScripts(packages), [
    '@weatherhub/web: test',
    '@weatherhub/api: type-check',
    '@weatherhub/api: test',
    '@weatherhub/api: build'
  ])
})

test('checkWorkspace passes when every package under the workspace globs has the scripts', () => {
  const root = tempWorkspace({
    'pnpm-workspace.yaml': WORKSPACE_YAML,
    'apps/web/package.json': pkg('web', ALL),
    'packages/shared/package.json': pkg('shared', ALL),
    'scripts/ci/package.json': pkg('outside-the-workspace', {})
  })
  try {
    assert.deepEqual(checkWorkspace(root), { count: 2, missing: [] })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('checkWorkspace reports a workspace folder without package.json', () => {
  const root = tempWorkspace({
    'pnpm-workspace.yaml': WORKSPACE_YAML,
    'apps/web/README.md': 'manifest forgotten'
  })
  try {
    assert.deepEqual(checkWorkspace(root), { count: 0, missing: ['apps/web: package.json'] })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('checkWorkspace names a package without "name" by its folder and skips hidden folders', () => {
  const root = tempWorkspace({
    'pnpm-workspace.yaml': WORKSPACE_YAML,
    'apps/api/package.json': JSON.stringify({ scripts: { build: 'nest build' } }),
    'apps/.cache/notes.txt': 'editor or tool state, not a package'
  })
  try {
    assert.deepEqual(checkWorkspace(root), {
      count: 1,
      missing: ['apps/api: type-check', 'apps/api: test']
    })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('checkWorkspace names the file when a package.json is not valid JSON', () => {
  const root = tempWorkspace({
    'pnpm-workspace.yaml': WORKSPACE_YAML,
    'packages/shared/package.json': '{ "name": "shared", }'
  })
  try {
    assert.throws(() => checkWorkspace(root), /packages\/shared\/package\.json is not valid JSON/)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('checkWorkspace reports a package that lacks a script', () => {
  const root = tempWorkspace({
    'pnpm-workspace.yaml': WORKSPACE_YAML,
    'apps/api/package.json': pkg('api', { 'type-check': 'tsc', build: 'nest build' })
  })
  try {
    assert.deepEqual(checkWorkspace(root), { count: 1, missing: ['api: test'] })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
