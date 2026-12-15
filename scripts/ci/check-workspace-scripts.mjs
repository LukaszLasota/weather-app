// Fails when a workspace package lacks a script that CI runs with `pnpm -r`.
// `pnpm -r <script>` silently skips packages without it, so a missing `test`
// would leave that package untested while CI stays green.
//
// Usage: node scripts/ci/check-workspace-scripts.mjs [repo-root]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

export const REQUIRED_SCRIPTS = ['type-check', 'test', 'build']

/**
 * Folders from the `packages:` list of pnpm-workspace.yaml. Only `<dir>/*`
 * entries are supported; anything else throws, so a new kind of pattern
 * cannot slip past this check unnoticed.
 */
export function workspaceDirs(workspaceYaml) {
  // Drop comments first: a comment line must not end the list early.
  const yaml = workspaceYaml.replace(/^[ \t]*#.*$\n?/gm, '').replace(/[ \t]+#.*$/gm, '')
  const list = yaml.match(/^packages:\s*\n((?:[ \t]+-[^\n]*\n?)+)/m)
  if (!list) throw new Error('pnpm-workspace.yaml has no packages list')
  return [...list[1].matchAll(/^[ \t]+-[ \t]*(.+?)[ \t]*$/gm)].map(([, raw]) => {
    const pattern = raw.replace(/^(['"])(.*)\1$/, '$2')
    const dir = pattern.match(/^([A-Za-z0-9._-]+)\/\*$/)?.[1]
    if (!dir) throw new Error(`unsupported workspace pattern "${pattern}" (expected "<dir>/*")`)
    return dir
  })
}

/**
 * Package folders in the given workspace folders: their package.json, or null
 * when it is missing (pnpm would ignore such a folder, so it is reported).
 */
function readPackageFolders(root, dirs) {
  return dirs.flatMap((dir) => {
    const parent = join(root, dir)
    if (!existsSync(parent)) return []
    return readdirSync(parent, { withFileTypes: true })
      .filter((entry) => entry.isDirectory())
      .map((entry) => {
        const manifest = join(parent, entry.name, 'package.json')
        return {
          folder: `${dir}/${entry.name}`,
          pkg: existsSync(manifest) ? JSON.parse(readFileSync(manifest, 'utf8')) : null
        }
      })
  })
}

/** "<package>: <script>" for every required script a package does not define. */
export function missingScripts(packages, required = REQUIRED_SCRIPTS) {
  return packages.flatMap((pkg) =>
    required.filter((script) => !pkg.scripts?.[script]).map((script) => `${pkg.name}: ${script}`)
  )
}

/** Checks the workspace at `root`: how many packages, and which manifests or scripts are missing. */
export function checkWorkspace(root) {
  const dirs = workspaceDirs(readFileSync(join(root, 'pnpm-workspace.yaml'), 'utf8'))
  const folders = readPackageFolders(root, dirs)
  const packages = folders.flatMap(({ pkg }) => (pkg ? [pkg] : []))
  const withoutManifest = folders
    .filter(({ pkg }) => !pkg)
    .map(({ folder }) => `${folder}: package.json`)
  return { count: packages.length, missing: [...withoutManifest, ...missingScripts(packages)] }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = resolve(process.argv[2] ?? fileURLToPath(new URL('../..', import.meta.url)))
  const { count, missing } = checkWorkspace(root)
  if (missing.length > 0) {
    console.error(`Workspace packages with missing files or scripts:\n  ${missing.join('\n  ')}`)
    process.exit(1)
  }
  console.log(`All ${count} workspace packages define: ${REQUIRED_SCRIPTS.join(', ')}.`)
}
