// Fails when a workspace package lacks a script that CI runs with `pnpm -r`.
// `pnpm -r <script>` silently skips packages without it, so a missing `test`
// would leave that package untested while CI stays green.
//
// Usage: node scripts/ci/check-workspace-scripts.mjs
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REQUIRED_SCRIPTS = ['type-check', 'test', 'build']

/** Folders listed in pnpm-workspace.yaml. */
const WORKSPACE_DIRS = ['apps', 'packages']

/** package.json contents of every workspace package under `root`. */
export function workspacePackages(root) {
  return WORKSPACE_DIRS.flatMap((dir) => {
    const parent = join(root, dir)
    if (!existsSync(parent)) return []
    return readdirSync(parent, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => join(parent, entry.name, 'package.json'))
      .filter((manifest) => existsSync(manifest))
      .map((manifest) => JSON.parse(readFileSync(manifest, 'utf8')))
  })
}

/** "<package>: <script>" for every required script a package does not define. */
export function missingScripts(packages, required = REQUIRED_SCRIPTS) {
  return packages.flatMap((pkg) =>
    required.filter((script) => !pkg.scripts?.[script]).map((script) => `${pkg.name}: ${script}`)
  )
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('../..', import.meta.url))
  const packages = workspacePackages(root)
  const missing = missingScripts(packages)
  if (missing.length > 0) {
    console.error(`Workspace packages without required scripts:\n  ${missing.join('\n  ')}`)
    process.exit(1)
  }
  console.log(`All ${packages.length} workspace packages define: ${REQUIRED_SCRIPTS.join(', ')}.`)
}
