import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { test } from 'node:test'
import { REQUIRED_SCRIPTS, missingScripts, workspacePackages } from './check-workspace-scripts.mjs'

test('REQUIRED_SCRIPTS are the ones CI runs in every package', () => {
  assert.deepEqual(REQUIRED_SCRIPTS, ['type-check', 'test', 'build'])
})

test('missingScripts lists each package and script that is absent', () => {
  const packages = [
    {
      name: '@weatherhub/shared',
      scripts: { 'type-check': 'tsc', test: 'vitest run', build: 'tsc' }
    },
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

test('workspacePackages reads package.json from apps/* and packages/* only', () => {
  const root = mkdtempSync(join(tmpdir(), 'ws-scripts-'))
  try {
    for (const dir of ['apps/web', 'packages/shared', 'apps/no-manifest', 'scripts/ci']) {
      mkdirSync(join(root, dir), { recursive: true })
    }
    writeFileSync(join(root, 'apps/web/package.json'), '{"name":"web","scripts":{"test":"x"}}')
    writeFileSync(join(root, 'packages/shared/package.json'), '{"name":"shared"}')
    writeFileSync(join(root, 'scripts/ci/package.json'), '{"name":"not-a-workspace-package"}')
    const names = workspacePackages(root).map((pkg) => pkg.name)
    assert.deepEqual(names.sort(), ['shared', 'web'])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})

test('workspacePackages returns nothing when the folders do not exist', () => {
  const root = mkdtempSync(join(tmpdir(), 'ws-scripts-'))
  try {
    assert.deepEqual(workspacePackages(root), [])
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
})
